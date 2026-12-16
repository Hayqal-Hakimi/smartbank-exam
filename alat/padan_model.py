#!/usr/bin/env python3
"""Lapis 3 padanan soalan<->skema: model sahkan baki yang peraturan tak padan.

Hanya untuk skema yang masih belum dipakai selepas pasang.py (nama/id/tajuk).
Setiap skema = satu panggilan; calon kertas (3 teratas ikut persamaan token)
diberi terus, model pilih satu atau "tiada".

Keputusan Hayqal 13 Dis: 2 lajur savant + 1 lajur Flash.
Keluaran: kerja/pasang-model.csv (kertas, skema, keyakinan, model) — pasang.py
membacanya pada larian seterusnya dan mengira jawapan.csv semula.

Guna:
  python3 padan_model.py               # semua baki
  python3 padan_model.py --kertas 1804 # satu skema
"""
import argparse
import csv
import json
import os
import re
import subprocess
import sys
from queue import Queue
from threading import Lock, Thread

import agih
import pasang as P

MODEL = 'opencode-go/subq-savant-1.4-free'
SANDARAN = 'opencode-go/deepseek-v4.1-flash'
LAJUR = [MODEL, MODEL, SANDARAN]
if os.environ.get('PADAN_LAJUR'):
    LAJUR = [m.strip() for m in os.environ['PADAN_LAJUR'].split(',') if m.strip()]
CUBAAN = 3
CALON = 3                 # bilangan kertas dicadang kepada model
KEPALA = 700              # aksara kepala setiap dokumen dihantar
YAKIN_MIN = float(os.environ.get('PADAN_YAKIN_MIN', '0.7'))


def kepala(src, sub, stem):
    teks = P.teks_halaman(src, sub, stem, maks=2)
    teks = re.sub(r'\s+', ' ', teks).strip()
    return teks[:KEPALA]


def prompt(nama_skema, teks_skema, calon):
    baris = '\n'.join(f'{huruf}) {nama}\n   {" ".join(t.split())[:300]}'
                      for huruf, (nama, t) in zip('ABCDEF', calon))
    return f"""Engkau pemeriksa arkib kertas SPM Matematik.
SATU fail skema perlu dipadankan dengan kertas soalan yang SAMA
(tahun + negeri/sekolah + kod K1/K2 + set).

Skema: {nama_skema}
   {teks_skema}

Calon kertas soalan:
{baris}

Balas JSON sahaja: {{"pilihan":"A","keyakinan":0.9}}
Kalau tiada calon yang benar-benar sama, balas {{"pilihan":"tiada"}}.
Jangan teka — lebih baik "tiada" daripada padanan salah.
"""


def panggil(model, teks):
    try:
        r = subprocess.run(['opencode', 'run', '-m', model, '--archived', teks],
                           capture_output=True, text=True, timeout=600)
    except subprocess.TimeoutExpired:
        return None, 'timeout'
    if r.returncode:
        return None, (r.stderr or r.stdout or 'gagal')[-160:]
    return r.stdout, ''


def ambil_json(teks):
    if not teks:
        return None
    for m in re.finditer(r'\{', teks):
        dalam = 0
        for i in range(m.start(), len(teks)):
            if teks[i] == '{':
                dalam += 1
            elif teks[i] == '}':
                dalam -= 1
                if dalam == 0:
                    try:
                        return json.loads(teks[m.start():i + 1])
                    except Exception:
                        break
    return None


def baki():
    """Skema belum dipakai + kertas belum berpasangan."""
    pakai_skema, pakai_kertas = set(), set()
    if os.path.exists(f'{agih.KERJA}/pasangan.csv'):
        with open(f'{agih.KERJA}/pasangan.csv', newline='', encoding='utf-8') as f:
            for r in csv.DictReader(f):
                if r['status'] == 'auto':
                    pakai_skema.add(r['skema'])
                    pakai_kertas.add(r['kertas'])
    kertas = {f for _, f in P.senarai('soalan')} - pakai_kertas
    skema = [(s, f) for s, f in P.senarai('skema') if f not in pakai_skema]
    return skema, kertas


def calon_untuk(src, nama_skema, kertas_bebas):
    """Calon: (1) kertas dalam +-IMBAS_ID id dan jenis sama, (2) persamaan token."""
    jenis = P.jenis_dari_nama(nama_skema)
    id_skema = P.id_dari_nama(nama_skema)
    pilih = []
    if id_skema is not None:
        dekat = []
        for g in kertas_bebas:
            ig = P.id_dari_nama(g)
            if ig is None or P.jenis_dari_nama(g) not in (jenis, ''):
                continue
            jarak = abs(ig - id_skema)
            if 0 < jarak <= P.IMBAS_ID:
                dekat.append((jarak, g))
        dekat.sort()
        pilih = [g for _, g in dekat]
    if len(pilih) < CALON:
        ts = P.token(kepala(src, 'skema', os.path.splitext(nama_skema)[0]))
        skor = []
        for g in kertas_bebas:
            if g in pilih or P.jenis_dari_nama(g) not in (jenis, ''):
                continue
            tg = P.token(kepala(src, 'soalan', os.path.splitext(g)[0]))
            if ts and tg:
                skor.append((len(ts & tg) / len(ts | tg), g))
        skor.sort(reverse=True)
        pilih += [g for _, g in skor[:CALON - len(pilih)]]
    return [(g, kepala(src, 'soalan', os.path.splitext(g)[0])) for g in pilih[:CALON]]


def satu(src, nama_skema, kertas_bebas, akar):
    stem = os.path.splitext(nama_skema)[0]
    cache = f'{akar}/padan/{src}/{stem}.json'
    if os.path.exists(cache):
        with open(cache, encoding='utf-8') as f:
            return json.load(f)
    calon = calon_untuk(src, nama_skema, kertas_bebas)
    if not calon:
        return {}
    teks = prompt(nama_skema, kepala(src, 'skema', stem), calon)
    hasil = {}
    for m in dict.fromkeys(LAJUR):
        for cubaan in range(1, CUBAAN + 1):
            out, ralat = panggil(m, teks)
            data = ambil_json(out) if out else None
            if data:
                pilih = str(data.get('pilihan', '')).strip().upper()[:1]
                try:
                    yakin = float(data.get('keyakinan', 0))
                except Exception:
                    yakin = 0.0
                if pilih in 'ABCDEF'[:len(calon)]:
                    hasil = {'kertas': calon['ABCDEF'.index(pilih)][0],
                             'keyakinan': round(max(0.0, min(yakin, 1.0)), 2),
                             'model': m}
                else:
                    hasil = {'kertas': '', 'keyakinan': 0.0, 'model': m}
            if hasil:
                break
            agih.log(f'  {stem}: {m} cubaan {cubaan} gagal: {ralat or "jawapan tidak sah"}')
        if hasil:
            break
    if not hasil:
        return {}
    os.makedirs(os.path.dirname(cache), exist_ok=True)
    with open(cache, 'w', encoding='utf-8') as f:
        json.dump(hasil, f, ensure_ascii=False, indent=1)
    return hasil


def main():
    akar = os.path.dirname(agih.KERJA)
    ap = argparse.ArgumentParser()
    ap.add_argument('--kertas', default='')
    args = ap.parse_args()

    skema, kertas_bebas = baki()
    if args.kertas:
        skema = [x for x in skema if args.kertas in x[1]]
    kertas_bebas = {f for f in kertas_bebas if f}
    agih.log(f'padan-model: {len(skema)} skema baki, {len(kertas_bebas)} kertas bebas')

    giliran = Queue()
    for item in sorted(skema):
        giliran.put(item)
    hasil, kunci = {}, Lock()

    def lajur(i):
        while True:
            try:
                src, nama = giliran.get_nowait()
            except Exception:
                return
            try:
                d = satu(src, nama, kertas_bebas, f'{akar}/kerja')
                if d.get('kertas'):
                    with kunci:
                        hasil[f'{src}/{nama}'] = d
            finally:
                giliran.task_done()

    benang = [Thread(target=lajur, args=(i,), daemon=True) for i in range(len(LAJUR))]
    for t in benang:
        t.start()
    for t in benang:
        t.join()

    keluar = f'{agih.KERJA}/pasang-model.csv'
    lama = {}
    if os.path.exists(keluar):
        with open(keluar, newline='', encoding='utf-8') as f:
            lama = {r['kertas']: r for r in csv.DictReader(f)}
    for k, d in hasil.items():
        lama[d['kertas']] = {'kertas': d['kertas'], 'skema': k.split('/', 1)[1],
                             'keyakinan': d['keyakinan'],
                             'status': 'auto' if d['keyakinan'] >= YAKIN_MIN
                             else 'semakan:yakin-rendah'}
    with open(keluar, 'w', newline='', encoding='utf-8') as f:
        w = csv.DictWriter(f, fieldnames=['kertas', 'skema', 'keyakinan', 'status'])
        w.writeheader()
        w.writerows(lama.values())
    agih.log(f'padan-model: {len(hasil)} padanan baharu, {len(lama)} jumlah -> {keluar}')


if __name__ == '__main__':
    main()
