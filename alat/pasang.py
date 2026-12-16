#!/usr/bin/env python3
"""
pasang.py — lapisan yang hilang dalam SOP ingest: **padankan soalan <-> skema**.

Dua kaedah, ikut sumber:
  1. NAMA  — nama fail skema mengandungi nama fail soalan (kuat untuk spmpaper:
             "2024 Kelantan Matematik K1 K2 Skema" memadankan K1 dan K2).
  2. TAJUK — persamaan token halaman pertama teks OCR (untuk edukaji, yang id
             failnya tidak sepadan: soalan 1728 / skema 1729).

Keluaran: kerja/pasangan.csv (kertas, skema, jenis, kaedah, skor, status)
          kerja/jawapan.csv  (kertas, label)  label = ada_skema | cadangan_sahaja | tiada

Guna:
  python3 pasang.py            # semua
  python3 pasang.py --kertas 1728
"""
import argparse
import csv
import hashlib
import os
import re
from collections import defaultdict
from functools import lru_cache

AKAR = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
CORPUS = f'{AKAR}/corpus'
KERJA = f'{AKAR}/kerja'
SUMBER = ('edu', 'spmpaper', 'spmtrial')

# Keputusan Hayqal 13 Dis (malam): edukaji guna id fail, skema biasanya id+1..+3
# (soalan 1728-kertas-2.pdf <-> skema 1729-kertas-2-skema.pdf). Satu sumber:
IMBAS_ID = int(os.environ.get('PASANG_IMBAS_ID', '3'))

HENTI = {'yang', 'dengan', 'untuk', 'dalam', 'adalah', 'ialah', 'pada', 'dan',
         'atau', 'ini', 'itu', 'dari', 'kepada', 'tidak', 'akan', 'juga', 'oleh',
         'satu', 'dua', 'tiga', 'tahun', 'kertas', 'soalan', 'jawapan', 'skema',
         'paper', 'answer', 'scheme', 'matematik', 'mathematics', 'markah',
         'minutes', 'minit', 'jam', 'hour', 'page', 'halaman', 'sulit', 'modul',
         'jangan', 'buka', 'sehingga', 'diberitahu', 'section', 'bahagian'}

CADANGAN_RE = re.compile(
    r'(cadangan\s+jawapan|jawapan\s+cadangan|suggested\s+answer|answer\s+scheme|'
    r'peraturan\s+pemarkahan|marking\s+scheme|skema\s+jawapan)', re.I)
LABEL_JAWAPAN_RE = re.compile(r'^\s*(jawapan|answers?)\s*:?\s*$', re.I | re.M)


def token(teks):
    t = re.sub(r'[^a-z0-9 ]', ' ', teks.lower())
    return {w for w in t.split() if len(w) >= 4 and w not in HENTI and not w.isdigit()}


def jenis_dari_nama(nama):
    n = nama.lower()
    m = re.search(r'\b(kertas|paper)\s*-?\s*([12])\b', n)
    if m:
        return 'objektif' if m.group(2) == '1' else 'subjektif'
    m = re.search(r'\bk\s*-?\s*([12])\b', n)
    if m:
        return 'objektif' if m.group(1) == '1' else 'subjektif'
    return ''


@lru_cache(maxsize=None)
def cincang(path):
    """sha256 fail — untuk kenal skema yang kandungannya sama walau nama lain."""
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for b in iter(lambda: f.read(1 << 20), b''):
            h.update(b)
    return h.hexdigest()


NEGERI_KUNCI = ('JOHOR', 'KEDAH', 'KELANTAN', 'MELAKA', 'NEGERI SEMBILAN',
                'PAHANG', 'PERAK', 'PERLIS', 'PULAU PINANG', 'PENANG', 'SABAH',
                'SARAWAK', 'SELANGOR', 'TERENGGANU', 'KUALA LUMPUR',
                'PUTRAJAYA', 'LABUAN', 'BINTULU', 'MUAR')
KOD_KUNCI = {'SEKOLAH BERASRAMA PENUH': 'SBP', 'MRSM': 'MRSM', 'SMKA': 'SMKA',
             'SABK': 'SABK', 'YAYASAN ISLAM': 'YIK', 'SPM(U)': 'SPMU'}


@lru_cache(maxsize=None)
def kunci_muka(src, sub, stem):
    """Kunci muka depan: (tahun, kod kertas {1,2}, negeri / kod sekolah).

    Kertas edukaji dinamakan id ("1794-kertas-1"), skema dinamakan negeri+tahun
    ("SKEMA_MATEMATIK SBP-2025") — nama tak boleh bertemu, tetapi muka depan
    kedua-duanya menulis tahun + sekolah yang sama. Hanya 500 aksara pertama
    (kepala surat), supaya teks soalan tak menyumbang negeri palsu.
    """
    T = re.sub(r'\s+', ' ', teks_halaman(src, sub, stem, maks=1)).upper()[:500]
    tahun = set(re.findall(r'\b20(?:2[0-9])\b', T))
    kod = set(re.findall(r'1449\s*/\s*([12])', T))
    if re.search(r'1449\s*/\s*1\s*/\s*2', T) or re.search(r'K\s*1\s*[&+]\s*K\s*2', T):
        kod = {'1', '2'}
    ins = ({n for n in NEGERI_KUNCI if n in T} |
           {v for k, v in KOD_KUNCI.items() if k in T})
    return tahun, kod, ins


@lru_cache(maxsize=None)
def tok_penuh(src, sub, stem):
    """Token seluruh dokumen — untuk kenal salinan dokumen yang sama."""
    return frozenset(token(teks_halaman(src, sub, stem, maks=None)))


def dokumen_unik(calon, sumber_skema, ambang=0.85):
    """Buang calon yang salinan dokumen SAMA (imbas semula, PDF lain, jaccard tinggi).

    Perbandingan penuh, bukan sidik hash: satu halaman ber-OCR bising sudah cukup
    memecahkan hash walaupun dokumennya sama.
    """
    unik, simpan = [], []
    for c in calon:
        g = c[0]
        tg = tok_penuh(sumber_skema[g], 'skema', os.path.splitext(g)[0])
        if tg and any(len(tg & tu) / max(1, len(tg | tu)) >= ambang for tu in simpan):
            continue
        simpan.append(tg)
        unik.append(c)
    return unik


def kunci_nama(nama):
    s = os.path.splitext(nama)[0].lower()
    s = re.sub(r'\b(kertas|paper)\s*-?\s*([12])\b', r'k\2', s)
    s = re.sub(r'\bskema\b|\banswer\b|\bscheme\b|\bjawapan\b', ' ', s)
    # "Set 1"/"Set 2" ialah edaran kertas, bukan identiti kertas: satu skema
    # selalunya dikongsi dua set. Buang supaya padanan nama tak tersekat.
    s = re.sub(r'\bset\s*-?\s*[12]\b|\bset\b', ' ', s)
    s = re.sub(r'[^a-z0-9 ]', ' ', s)
    return re.sub(r'\s+', ' ', s).strip()


def id_dari_nama(nama):
    # Id fail edukaji: "1728-kertas-2.pdf". Tahun ("2025 Melaka ...") bukan id.
    m = re.match(r'\s*(\d{3,4})-(?=\S)', nama)
    return int(m.group(1)) if m else None


def kombinasi(nama):
    """Skema satu fail untuk K1 + K2 (contoh: '2024 MRSM Matematik Skema')."""
    n = nama.lower()
    k1 = re.search(r'\bk\s*-?\s*1\b|kertas\s*-?\s*1\b|paper\s*-?\s*1\b', n)
    k2 = re.search(r'\bk\s*-?\s*2\b|kertas\s*-?\s*2\b|paper\s*-?\s*2\b', n)
    return bool(k1 and k2) or not (k1 or k2)


def kombinasi_penuh(src, nama):
    """Skema satu fail untuk K1 + K2 — ikut nama ATAU muka depan (1449/1/2)."""
    if kombinasi(nama):
        return True
    kod = kunci_muka(src, 'skema', os.path.splitext(nama)[0])[1]
    return kod == {'1', '2'}


def teks_halaman(src, sub, stem, maks=3):
    d = f'{KERJA}/ocr/{src}/{sub}/{stem}'
    if not os.path.isdir(d):
        return ''
    keluar = []
    fail = sorted(os.listdir(d))
    for f in (fail if maks is None else fail[:maks]):
        if f.endswith('.txt'):
            with open(f'{d}/{f}', encoding='utf-8', errors='ignore') as fh:
                keluar.append(fh.read())
    return '\n'.join(keluar)


def senarai(sub):
    out = []
    for src in SUMBER:
        p = f'{CORPUS}/{src}/{sub}'
        if os.path.isdir(p):
            for f in sorted(os.listdir(p)):
                if f.endswith('.pdf'):
                    out.append((src, f))
    return out


def jawapan_dalam_kertas(src, nama):
    """Kertas soalan yang membawa jawapan sendiri di halaman akhir."""
    stem = os.path.splitext(nama)[0]
    d = f'{KERJA}/ocr/{src}/soalan/{stem}'
    if not os.path.isdir(d):
        return False
    fail = sorted(f for f in os.listdir(d) if f.endswith('.txt'))
    for f in fail[-3:]:
        with open(f'{d}/{f}', encoding='utf-8', errors='ignore') as fh:
            t = fh.read()
        if CADANGAN_RE.search(t) or LABEL_JAWAPAN_RE.search(t):
            return True
    return False


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--kertas', default='')
    ap.add_argument('--ambang', type=float, default=0.45)
    args = ap.parse_args()

    soalan = [(s, f) for s, f in senarai('soalan') if args.kertas in f or not args.kertas]
    skema = [(s, f) for s, f in senarai('skema') if args.kertas in f or not args.kertas]

    # OCR teks: skema mesti sudah di-OCR; kalau belum, katakan terus.
    tok_soalan = {f'{s}/{f}': token(teks_halaman(s, 'soalan', os.path.splitext(f)[0]))
                  for s, f in soalan}
    tok_skema = {f'{s}/{f}': token(teks_halaman(s, 'skema', os.path.splitext(f)[0]))
                 for s, f in skema}
    kosong = [k for k, v in tok_skema.items() if not v]
    if kosong:
        print(f'AMARAN: {len(kosong)} skema belum di-OCR (tajuk kosong) — '
              f'padanan ikut nama sahaja. Contoh: {kosong[:2]}')

    ikut_jenis = defaultdict(list)
    global_jenis = defaultdict(list)
    for s, f in skema:
        j = jenis_dari_nama(f)
        # Skema kombinasi (satu fail untuk K1+K2) mesti masuk semua bakul jenis.
        tambah = {'objektif', 'subjektif'} if kombinasi(f) else set()
        for jj in tambah | {j}:
            ikut_jenis[(s, jj)].append(f)
            global_jenis[jj].append(f)

    # Kumpul calon setiap kertas, ikut tertib: nama -> id (+-IMBAS_ID) -> tajuk.
    sumber_skema = {f: s for s, f in skema}
    cadangan = []
    for s, f in soalan:
        jenis = jenis_dari_nama(f)
        kn = kunci_nama(f)
        calon = []
        # (1) nama: nama soalan mesti muncul dalam nama skema. Arah songsang
        # (nama skema dalam nama soalan) hanya sah untuk skema generik tanpa
        # penanda kertas — jika tidak "Perak K1 K2 Erata" curi "Perak K1 Skema".
        for g in ikut_jenis.get((s, jenis), []) + ikut_jenis.get((s, ''), []):
            kg = kunci_nama(g)
            if not kn:
                continue
            if set(kn.split()) <= set(kg.split()):
                calon.append((g, 'nama', 1.0))
            elif set(kg.split()) <= set(kn.split()) and kombinasi(g):
                calon.append((g, 'nama', 0.9))
        # Kandungan sama, nama berbeza (spmpaper simpan dua salinan) bukan dua
        # calon — ia satu skema, jadi jangan tandakan "dua-calon" kerananya.
        calon = list({g: (g, m, v) for g, m, v in calon}.values())
        calon.sort(key=lambda x: -x[2])
        calon = dokumen_unik(calon, sumber_skema)
        # (2) id: edukaji guna id fail (1728 <-> 1729), kod kertas mesti sama
        if not calon:
            ids = id_dari_nama(f)
            if ids is not None:
                for g in ikut_jenis.get((s, jenis), []) + ikut_jenis.get((s, ''), []):
                    ig = id_dari_nama(g)
                    if ig is None or ig == ids:
                        continue
                    jarak = abs(ig - ids)
                    if jarak <= IMBAS_ID:
                        calon.append((g, 'id', round(1 - jarak / (IMBAS_ID + 2), 2)))
        # (3) kunci muka depan: tahun + kod kertas + negeri/kod sekolah sama.
        # Diterima hanya bila calon TUNGGAL selepas sidik kandungan. Negeri
        # generik (JPN, MPSM, PPD) sengaja tak dikira — ia ada pada hampir semua
        # skema, jadi padanan akan salah. Tahun wajib ada pada kertas.
        if not calon:
            thn, kod, ins = kunci_muka(s, 'soalan', os.path.splitext(f)[0])
            if ins and thn:
                cal = []
                for g in global_jenis.get(jenis, []) + global_jenis.get('', []):
                    sg = sumber_skema[g]
                    gt, gk, gi = kunci_muka(sg, 'skema', os.path.splitext(g)[0])
                    if not (ins & gi) or (gt and not (thn & gt)):
                        continue
                    if kod and gk and not (kod & gk):
                        continue
                    cal.append(g)
                cal = dokumen_unik([(g, '', 0) for g in cal], sumber_skema)
                if len(cal) == 1:
                    calon.append((cal[0][0], 'kunci', 0.8))
        # (4) tajuk: persamaan token halaman pertama
        if not calon:
            ts = tok_soalan[f'{s}/{f}']
            for g in global_jenis.get(jenis, []) + global_jenis.get('', []):
                tg = tok_skema.get(f'{sumber_skema.get(g)}/{g}') or set()
                if not ts or not tg:
                    continue
                skor = len(ts & tg) / len(ts | tg)
                if skor >= args.ambang:
                    calon.append((g, 'tajuk', round(skor, 2)))
        calon.sort(key=lambda x: -x[2])
        if calon:
            cadangan.append((calon[0][2], f, jenis, s, calon[0][0], calon[0][1],
                             len(calon) > 1 and calon[1][2] >= calon[0][2] - 0.08))

    # Agihan: satu skema satu kertas, KECUALI skema kombinasi (satu fail untuk K1+K2).
    cadangan.sort(key=lambda x: -x[0])
    baris, dapat, dipakai, ragu_map = [], {}, set(), {}
    for skor, f, jenis, s, g, kaedah, ragu in cadangan:
        if f in dapat or (g in dipakai and not kombinasi(g)):
            continue
        if ragu:
            baris.append([f, g, jenis, kaedah, skor, 'semakan:dua-calon'])
            ragu_map[f] = (g, kaedah, skor, jenis)
            continue
        dapat[f] = (g, kaedah, skor, jenis, 'auto')
        dipakai.add(g)

    # (4) model: baki yang peraturan tak dapat, disahkan lapis padan_model.py
    model_csv = f'{KERJA}/pasang-model.csv'
    if os.path.exists(model_csv):
        with open(model_csv, newline='', encoding='utf-8') as fh:
            for r in csv.DictReader(fh):
                if r['kertas'] in dapat or r['skema'] in dipakai:
                    continue
                dapat[r['kertas']] = (r['skema'], 'model', float(r['keyakinan']),
                                      jenis_dari_nama(r['kertas']), r['status'])
                dipakai.add(r['skema'])

    # (3b) kongsi: satu skema gabungan (muka depan tulis 1449/1 DAN 1449/2)
    # boleh berkhidmat untuk K1 dan K2 — keputusan Hayqal 14 Dis: "2 set soalan,
    # 1 skema". Hanya untuk kertas yang masih tiada skema, dan hanya bila calon
    # gabungan itu tunggal selepas sidik kandungan.
    kombi = [(sg, g) for sg, g in skema if kombinasi_penuh(sg, g)]
    for s, f in soalan:
        if f in dapat:
            continue
        jenis = jenis_dari_nama(f)
        thn, kod, ins = kunci_muka(s, 'soalan', os.path.splitext(f)[0])
        kn = set(kunci_nama(f).split())
        cal = []
        for sg, g in kombi:
            if jenis and jenis_dari_nama(g) not in (jenis, ''):
                continue
            gt, gk, gi = kunci_muka(sg, 'skema', os.path.splitext(g)[0])
            nama_sama = kn and kn <= set(kunci_nama(g).split())
            kunci_sama = (ins and thn and (ins & gi) and (thn & gt)
                          and (not kod or not gk or bool(kod & gk)))
            if nama_sama or kunci_sama:
                cal.append(g)
        cal = [c[0] for c in dokumen_unik([(g, '', 0) for g in cal], sumber_skema)]
        if len(cal) == 1:
            dapat[f] = (cal[0], 'kongsi', 0.75, jenis, 'auto')
            dipakai.add(cal[0])


    jawapan = []
    for s, f in soalan:
        if f in dapat:
            g, kaedah, skor, jenis, status = dapat[f]
            baris.append([f, g, jenis, kaedah, skor, status])
            jawapan.append([f, 'ada_skema'])
        else:
            label = ('cadangan_sahaja'
                     if f in ragu_map or jawapan_dalam_kertas(s, f) else 'tiada')
            jawapan.append([f, label])

    # Pasangan manual (kertas,skema): menang atas padanan auto. Guna bila nama
    # fail sumber berbeza (cth "K2 SMKA" vs skema gabungan K1+K2 fail lain).
    manual = f'{KERJA}/pasangan-manual.csv'
    if os.path.exists(manual):
        with open(manual, newline='', encoding='utf-8') as fh:
            paksa = {r['kertas']: r['skema'] for r in csv.DictReader(fh)}
        ada_skema = {os.path.basename(g) for _, g in senarai('skema')}
        baris = [b for b in baris if b[0] not in paksa]
        for f, g in paksa.items():
            if os.path.basename(g) not in ada_skema:
                print(f'MANUAL GAGAL: skema tiada untuk {f} -> {g}')
                continue
            jenis = jenis_dari_nama(f)
            baris.append([f, os.path.basename(g), jenis, 'manual', 1.0, 'auto'])
            jawapan = [[x, 'ada_skema' if x == f else y] for x, y in jawapan]

    os.makedirs(KERJA, exist_ok=True)
    with open(f'{KERJA}/pasangan.csv', 'w', newline='', encoding='utf-8') as fh:
        w = csv.writer(fh)
        w.writerow(['kertas', 'skema', 'jenis', 'kaedah', 'skor', 'status'])
        w.writerows(baris)
    with open(f'{KERJA}/jawapan.csv', 'w', newline='', encoding='utf-8') as fh:
        w = csv.writer(fh)
        w.writerow(['kertas', 'label'])
        w.writerows(jawapan)

    kira = defaultdict(int)
    for _, label in jawapan:
        kira[label] += 1
    print(f'pasangan: {len(baris)} padanan ({sum(1 for b in baris if b[5] == "auto")} auto, '
          f'{sum(1 for b in baris if b[5] != "auto")} semakan) | '
          f'ada_skema {kira["ada_skema"]}, cadangan_sahaja {kira["cadangan_sahaja"]}, '
          f'tiada {kira["tiada"]} | {len(soalan)} kertas soalan')


if __name__ == '__main__':
    main()
