#!/usr/bin/env python3
"""Lapis 2: model menyemak calon bab dari kamus. Satu panggilan setiap kertas.

    python3 tag_model.py                    # semua unit dalam boundary.csv
    python3 tag_model.py --kertas Kedah     # tapis nama fail

Keluaran: kerja/model.csv (unit_id, bab_utama, bab_sampingan, keyakinan, model)
Cache setiap kertas di kerja/model/<sumber>/<stem>.json — jalan semula tidak
memanggil model lagi (resumable). Model percuma dahulu; kalau jawapan tidak
boleh diurai atau kod bab tidak sah, ulang dengan model sandaran (Flash).
"""
import argparse
import csv
import json
import os
import re
import subprocess
import sys
import threading
from queue import Queue

import agih

MODEL = 'opencode-go/subq-savant-1.4-free'      # percuma
SANDARAN = 'opencode-go/deepseek-v4.1-flash'    # berbayar, jaring
# Keputusan Hayqal 13 Dis (malam): 4 lajur — 2 savant + 2 Flash.
# Savant beratur (had kadar ~5-7 min/panggilan bila 2 serentak), Flash ~55 s.
LAJUR = [MODEL, MODEL, SANDARAN, SANDARAN]
CUBAAN = 3
# Teks setiap unit kini teks SOALAN itu sahaja (bukan halaman penuh), jadi had
# boleh lebih longgar; masih dipotong supaya prompt tidak membengkak.
PAPAN = int(os.environ.get('TAG_PAPAN', '1200'))
# Naikkan bila cara teks/prompt berubah — cache lama tidak boleh dipakai.
VERSI = 'v2-soalan'
SERENTAK = 15        # unit setiap panggilan — 40 unit sekali buat model terpotong


def senarai_bab():
    return [f'{kod} = {nama}' for kod, nama, _ in agih.BAB]


def prompt(nama_kertas, unit):
    baris = []
    for u in unit:
        calon = ' '.join(f'{k}({n})' for k, n in u['calon']) or 'tiada'
        baris.append(f'[{u["no"]}] calon: {calon}\n{u["teks"][:PAPAN]}')
    return f"""Engkau pemeriksa tag bab Matematik KSSM Tingkatan 4/5 (SPM).
Kertas: {nama_kertas}

Senarai bab yang sah:
{chr(10).join(senarai_bab())}

Setiap item di bawah ialah SATU soalan. `calon` = cadangan kamus kata kunci
(dengan bilangan padanan). Kamus sering salah; engkau yang tentukan.

Peraturan:
- bab_utama = bab yang paling menentu bagi soalan itu.
- bab_sampingan = bab lain yang jelas digunakan (boleh "").
- keyakinan = 0.0-1.0, jujur. 0.9+ hanya jika jelas.
- Kod mesti dari senarai di atas. Jangan reka kod baharu.

Balas JSON sahaja, tiada teks lain, tiada blok kod:
[{{"no":1,"bab_utama":"T4-B3","bab_sampingan":"","keyakinan":0.95}}]

Soalan:
{chr(10).join(baris)}
"""


def panggil(model, teks):
    """Pulangkan (teks_output, kos_masa) atau (None, ralat)."""
    try:
        r = subprocess.run(
            ['opencode', 'run', '-m', model, '--archived', teks],
            capture_output=True, text=True, timeout=600)
    except subprocess.TimeoutExpired:
        return None, 'timeout'
    if r.returncode:
        return None, (r.stderr or r.stdout or 'gagal')[-160:]
    return r.stdout, ''


def ambil_json(teks):
    """Cari tatasusunan JSON pertama yang sah dalam output model."""
    if not teks:
        return None
    for m in re.finditer(r'\[', teks):
        for tamat in range(len(teks), m.start(), -1):
            cuba = teks[m.start():tamat]
            try:
                data = json.loads(cuba)
            except Exception:
                continue
            if isinstance(data, list) and data and isinstance(data[0], dict):
                return data
    return None


def sahkan(data, unit):
    """Kod bab mesti wujud; unit yang tidak dijawab dibiarkan kosong."""
    kod = {k for k, _, _ in agih.BAB}
    nombor = {str(u['no']) for u in unit}
    hasil = {}
    for item in data:
        try:
            no = str(int(item.get('no')))
            utama = str(item.get('bab_utama') or '').strip().upper()
            sampingan = str(item.get('bab_sampingan') or '').strip().upper()
            yakin = float(item.get('keyakinan'))
        except Exception:
            continue
        if no not in nombor or utama not in kod:
            continue
        if sampingan and (sampingan not in kod or sampingan == utama):
            sampingan = ''
        hasil[no] = (utama, sampingan, max(0.0, min(yakin, 1.0)))
    return hasil


def kertas_dari_boundary(rows, tapis):
    kertas = {}
    # Kertas pendua (kerja/buang.csv) tidak ditag: ia tidak masuk bank.
    buang = agih.senarai_buang()
    # `tapis` dicari pada sempadan perkataan: `--kertas 16-paper-1` tidak lagi
    # ikut menangkap `1916-paper-1`, tetapi `--kertas Kedah` masih berfungsi.
    pola = re.compile(r'(?<![0-9A-Za-z])' + re.escape(tapis)) if tapis else None
    for r in rows:
        if r['kertas'] in buang:
            continue
        if pola and not pola.search(os.path.basename(r['kertas'])):
            continue
        kertas.setdefault(r['kertas'], []).append(r)
    return kertas


def soalan_blok(teks, boleh):
    """Potong teks halaman ikut nombor soalan: {no: teks soalan itu}.

    OCR menulis setiap soalan bermula dengan nombornya (`12 Rajah 1 …`).
    Tanpa potongan ini setiap unit dalam halaman yang sama menerima teks
    seluruh halaman — kata kunci soalan jiran mencemar tag bab. `boleh` =
    nombor soalan yang memang dijangka pada halaman itu (dari boundary.csv),
    supaya nombor liar (`9 p`, nombor halaman, pilihan jawapan) tidak memulakan
    blok palsu.
    """
    blok, semasa, buf = {}, None, []
    for baris in teks.splitlines():
        # Nombor soalan boleh diikuti titik: OCR banyak kertas tulis `31. …`.
        # Regex lama mewajibkan ruang selepas nombor, jadi semua soalan bertitik
        # gagal dipotong dan unit jatuh balik ke teks seluruh halaman.
        m = re.match(r'\s*(?:soalan\s*)?(\d{1,2})(?=[\s.)\]]|$)', baris)
        if m and int(m.group(1)) in boleh:
            n = int(m.group(1))
            if semasa != n:
                if semasa is not None:
                    blok[semasa] = '\n'.join(buf)
                semasa, buf = n, [baris]
                continue
        if semasa is not None:
            buf.append(baris)
    if semasa is not None:
        blok[semasa] = '\n'.join(buf)
    return blok


def teks_unit(src, stem, medan, cache, no, peta):
    """Teks satu soalan; jatuh balik ke teks halaman bila nombor tak dijumpai."""
    if (src, stem) not in cache:
        cache[(src, stem)] = agih.teks_kertas(src, 'soalan', stem)
    hal = cache[(src, stem)]
    muka = agih.halaman_set(medan)
    for h, t in hal:
        if h in muka:
            blok = soalan_blok(t, peta.get(h, set()))
            if no in blok:
                return blok[no]
    return '\n'.join(t for h, t in hal if h in muka)


def jalankan_satu(kertas, rows, akar, model=MODEL, sandaran=SANDARAN):
    """Tag satu kertas; setiap bahagian 15 unit di-cache supaya boleh sambung."""
    src, nama = kertas.split('/', 1)
    stem = os.path.splitext(nama)[0]
    cache_dir = f'{akar}/model-{VERSI}/{src}/{stem}'
    os.makedirs(cache_dir, exist_ok=True)

    teks_cache = {}
    # halaman -> nombor soalan yang dijangka di situ (untuk potong teks soalan)
    peta = {}
    for r in rows:
        no = int(r['unit_id'].rsplit('#', 1)[-1])
        for h in agih.halaman_set(r['halaman']):
            peta.setdefault(h, set()).add(no)
    unit = []
    for r in rows:
        teks = teks_unit(src, stem, r['halaman'], teks_cache,
                         int(r['unit_id'].rsplit('#', 1)[-1]), peta)
        unit.append({'no': r['unit_id'].rsplit('#', 1)[-1], 'teks': teks,
                     'calon': _skor_pasangan(teks)[:3]})

    simpan, model_pakai = {}, set()
    for bahagian_no, mula in enumerate(range(0, len(unit), SERENTAK), 1):
        bahagian = unit[mula:mula + SERENTAK]
        fail_bahagian = f'{cache_dir}/b{bahagian_no:02d}.json'
        if os.path.exists(fail_bahagian):
            with open(fail_bahagian, encoding='utf-8') as f:
                bahagian_simpan = json.load(f)
            simpan.update(bahagian_simpan)
            model_pakai |= {v['model'] for v in bahagian_simpan.values()}
            continue

        dapat = {}
        for m in dict.fromkeys((model, sandaran)):
            for cubaan in range(1, CUBAAN + 1):
                out, ralat = panggil(m, prompt(nama, bahagian))
                data = ambil_json(out)
                dapat = sahkan(data, bahagian) if data else {}
                if len(dapat) >= max(1, len(bahagian) // 2):
                    model_pakai.add(m)
                    break
                agih.log(f'  {stem} b{bahagian_no}: {m} cubaan {cubaan} gagal: '
                         f'{ralat or f"{len(dapat)}/{len(bahagian)} unit sah"}')
            if len(dapat) >= max(1, len(bahagian) // 2):
                break

        if not dapat:
            continue
        bahagian_simpan = {str(no): {'bab_utama': u, 'bab_sampingan': smp,
                                     'keyakinan': round(y, 2),
                                     'model': '+'.join(sorted(model_pakai)) or '-'}
                           for no, (u, smp, y) in dapat.items()}
        with open(fail_bahagian, 'w', encoding='utf-8') as f:
            json.dump(bahagian_simpan, f, ensure_ascii=False, indent=1)
        simpan.update(bahagian_simpan)

    if not simpan:
        agih.log(f'  {stem}: model tidak beri jawapan sah — kekal semakan')
        return {}
    agih.log(f'  {stem}: {len(simpan)}/{len(unit)} unit ditag '
             f'({"+".join(sorted(model_pakai))})')
    return simpan


def _skor_pasangan(teks):
    t = teks.lower()
    skor = {}
    for kod, _, kata in agih.BAB:
        s = sum(agih.bilang_kata(t, k) for k in kata)
        if s:
            skor[kod] = s
    return sorted(skor.items(), key=lambda x: -x[1])


def main():
    akar_dir = os.path.dirname(agih.KERJA)
    ap = argparse.ArgumentParser()
    ap.add_argument('--kertas', default='')
    ap.add_argument('--pekerja', type=int, default=len(LAJUR),
                    help='kertas serentak; lajur 1-2 savant, lajur 3-4 Flash')
    args = ap.parse_args()

    masuk = f'{agih.KERJA}/boundary.csv'
    if not os.path.exists(masuk):
        agih.log('boundary.csv tiada — jalankan "sempadan" dahulu')
        return
    with open(masuk, newline='', encoding='utf-8') as f:
        rows = list(csv.DictReader(f))

    kertas = kertas_dari_boundary(rows, args.kertas)
    semua, guna_model, kunci = {}, set(), threading.Lock()

    giliran = Queue()
    for item in sorted(kertas.items()):
        giliran.put(item)

    def lajur(i):
        """Satu kertas pada satu masa setiap lajur; model lajur ditetapkan."""
        while True:
            try:
                nama, unit_rows = giliran.get_nowait()
            except Exception:
                return
            try:
                simpan = jalankan_satu(nama, unit_rows, f'{akar_dir}/kerja',
                                       model=LAJUR[i] if i < len(LAJUR) else MODEL)
                stem = os.path.splitext(nama.split('/', 1)[1])[0]
                with kunci:
                    for uid, item in simpan.items():
                        semua[f'{nama.split("/", 1)[0]}:{stem}#{uid}'] = item
                        guna_model.add(item['model'])
            finally:
                giliran.task_done()

    benang = [threading.Thread(target=lajur, args=(i,), daemon=True)
              for i in range(max(1, args.pekerja))]
    for t in benang:
        t.start()
    for t in benang:
        t.join()

    keluar = f'{agih.KERJA}/model.csv'
    # Gabung dengan hasil lama: larian bertapis (`--kertas`) tidak boleh
    # memadam tag kertas lain.
    lama = {}
    if os.path.exists(keluar):
        with open(keluar, newline='', encoding='utf-8') as f:
            lama = {r['unit_id']: r for r in csv.DictReader(f)}
    for uid, item in semua.items():
        lama[uid] = {'unit_id': uid, **item}
    with open(keluar, 'w', newline='', encoding='utf-8') as f:
        w = csv.writer(f)
        w.writerow(['unit_id', 'bab_utama', 'bab_sampingan', 'keyakinan', 'model'])
        for uid, item in lama.items():
            w.writerow([uid, item['bab_utama'], item['bab_sampingan'],
                        item['keyakinan'], item['model']])
    agih.log(f'model: {len(semua)} unit -> {keluar} (model: '
             f'{", ".join(sorted(guna_model)) or "tiada"})')


if __name__ == '__main__':
    main()
