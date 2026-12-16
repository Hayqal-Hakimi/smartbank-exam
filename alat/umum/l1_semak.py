#!/usr/bin/env python3
"""L1 — semakan read-only imej (tiada model LLM).

    python3 alat/umum/l1_semak.py --sampel
    python3 alat/umum/l1_semak.py --fail edu/1747-kertas-2/p11.jpg --fail ...
    python3 alat/umum/l1_semak.py --semua

Enam semakan: producer PDF, teks digital, senget, warna/bayang, dakwat merah,
kata kunci watermark (OCR sedia ada). Output: kerja/umum/l1.csv.
"""
import argparse
import csv
import os
import re
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.dirname(HERE))

import metrik

AKAR = metrik.AKAR
IMEJ = os.environ.get('IMEJ_DIR', 'bank/imej')
IMEJ_ABS = os.path.join(AKAR, IMEJ)
KORPUS = os.environ.get('L1_KORPUS', 'corpus')
KELUAR = os.environ.get('L1_KELUAR', 'kerja/umum/l1.csv')
MIN_AKSARA_DIGITAL = int(os.environ.get('L1_MIN_AKSARA_DIGITAL', '50'))
KATA_PROMO = tuple(x.strip() for x in os.environ.get(
    'L1_KATA_PROMO',
    'spmpaper,t.me,wa.me,whatsapp,telegram,facebook,fb.com,youtube,'
    'http://,https://,www.'
).split(',') if x.strip())
SEBELAH_RE = re.compile(os.environ.get(
    'L1_SEBELAH_RE', r'lihat[^\n]{0,20}s[ce]belah'), re.I)
LAJUR = ['fail', 'sumber', 'kertas', 'halaman', 'lebar', 'tinggi', 'nisbah',
         'isi_w', 'isi_h', 'cerah', 'kontras', 'tajam', 'latar_cerah', 'latar_sd',
         'senget', 'warna', 'warna_kuat', 'dakwat_merah', 'dakwat_biru', 'wm_kata',
         'label', 'pdf_producer', 'teks_digital', 'jenis', 'wm_jenis', 'tindakan']


def peta_pdf(rel, cache):
    """(producer, list teks setiap halaman) dari PDF sumber; cache per kertas."""
    bagian = rel.split(os.sep)
    sumber, stem = bagian[0], bagian[1]
    kunci = f'{sumber}/{stem}'
    if kunci in cache:
        return cache[kunci]
    pdf = os.path.join(AKAR, KORPUS, sumber, 'soalan', stem + '.pdf')
    if not os.path.exists(pdf):
        cache[kunci] = ('', [], False)
        return cache[kunci]
    prod = ''
    r = subprocess.run(['pdfinfo', pdf], capture_output=True, text=True)
    for baris in r.stdout.splitlines():
        if baris.startswith('Producer:'):
            prod = baris.split(':', 1)[1].strip()
    teks = subprocess.run(['pdftotext', '-layout', pdf, '-'],
                          capture_output=True, text=True).stdout
    halaman = teks.split('\f')
    cache[kunci] = (prod, halaman, True)
    return cache[kunci]


def pilih_fail(args):
    if args.sampel:
        import contact_sampel
        return [rel for rel, _ in contact_sampel.SAMPEL]
    if args.fail:
        return [x.replace('bank/imej/', '').lstrip('/') for x in args.fail]
    hasil = []
    for akar, _, fail in os.walk(IMEJ_ABS):
        for f in sorted(fail):
            if f.lower().endswith(('.jpg', '.jpeg', '.png')):
                rel = os.path.relpath(os.path.join(akar, f), IMEJ_ABS)
                if args.kertas and args.kertas not in rel:
                    continue
                hasil.append(rel)
    hasil.sort()
    if not args.semua:
        raise SystemExit('pilih --sampel, --fail, atau --semua (elak jalan seluruh bank tanpa sengaja)')
    return hasil[:args.had] if args.had else hasil


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--sampel', action='store_true', help='12 sampel contact sheet')
    ap.add_argument('--fail', action='append', default=[], help='fail relatif bank/imej (boleh ulang)')
    ap.add_argument('--semua', action='store_true')
    ap.add_argument('--kertas', default='')
    ap.add_argument('--had', type=int, default=0)
    ap.add_argument('--keluar', default=KELUAR)
    args = ap.parse_args()
    fail = pilih_fail(args)
    print(f'L1: {len(fail)} halaman -> {args.keluar}', flush=True)
    cache = {}
    rows = []
    for i, rel in enumerate(fail, 1):
        laluan = os.path.join(IMEJ_ABS, rel)
        bagian = rel.split(os.sep)
        sumber, stem = bagian[0], bagian[1]
        hal = int(''.join(filter(str.isdigit, os.path.splitext(bagian[-1])[0])) or 0)
        teks = metrik.teks_ocr_asli(sumber, stem, hal)
        m = metrik.ukur(laluan, teks)
        prod, halaman_pdf, ada_pdf = peta_pdf(rel, cache)
        teks_digital = len(halaman_pdf[hal - 1].strip()) if 0 < hal <= len(halaman_pdf) else 0
        jenis = 'tiada_pdf' if not ada_pdf else (
            'digital' if teks_digital >= MIN_AKSARA_DIGITAL else 'scan')
        wm = []
        if 'camscanner' in teks or 'cam scanner' in teks:
            wm.append('camscanner')
        if any(k in teks for k in KATA_PROMO):
            wm.append('promo')
        tindakan = []
        if wm:
            tindakan += ['buang_' + x for x in wm]
        if SEBELAH_RE.search(teks):
            tindakan.append('buang_sebelah')
        if m['dakwat_merah'] > imej_t_contengan():
            tindakan.append('buang_merah')
        if m['senget'] > 0 and m['senget'] > imej_t_senget():
            tindakan.append('deskew')
        if m['cerah'] < imej_t_cerah() or m['latar_sd'] > imej_t_latar_sd() or 'berwarna' in m['label']:
            tindakan.append('ratakan_latar')
        if 'tepi_kosong' in m['label'] or (
                jenis != 'digital' and ('kotor' in m['label'] or 'calon_screenshot' in m['label'])):
            tindakan.append('potong_tepi')
        if not tindakan and jenis == 'digital':
            tindakan = ['biar']
        rows.append({
            'fail': rel, 'sumber': sumber, 'kertas': f'{sumber}/{stem}', 'halaman': hal,
            **{k: m[k] for k in ('lebar', 'tinggi', 'nisbah', 'isi_w', 'isi_h', 'cerah',
                                 'kontras', 'tajam', 'latar_cerah', 'latar_sd', 'senget',
                                 'warna', 'warna_kuat', 'dakwat_merah', 'dakwat_biru',
                                 'wm_kata', 'label')},
            'pdf_producer': prod, 'teks_digital': teks_digital, 'jenis': jenis,
            'wm_jenis': '+'.join(wm), 'tindakan': ','.join(tindakan),
        })
        if i % 25 == 0 or i == len(fail):
            print(f'  {i}/{len(fail)}', flush=True)
    k = metrik.kunci_fail(args.keluar)
    try:
        metrik.simpan_merge(args.keluar, rows, LAJUR)
    finally:
        k.close()
    print('siap:', args.keluar, len(rows), 'baris')


def imej_t_contengan():
    import imej
    return imej.T_CONTENGAN


def imej_t_senget():
    import imej
    return imej.T_SENGET


def imej_t_cerah():
    import imej
    return imej.T_CERAH


def imej_t_latar_sd():
    import imej
    return imej.T_LATAR_SD


if __name__ == '__main__':
    main()
