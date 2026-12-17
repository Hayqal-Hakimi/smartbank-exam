#!/usr/bin/env python3
"""L2-check — tentukan sama ada hasilan L2 boleh terus ke L3 (deterministik).

    python3 alat/umum/l2_semak.py --sampel
    python3 alat/umum/l2_semak.py --semua

A = metrik imej (latar lebih sekata/cerah, kontras tidak jatuh, watermark hilang)
B = kebolehbacaan OCR (bilangan perkataan/aksara, keyakinan, token matematik)
A+B lulus -> L3; A lulus B gagal -> PP-OCRv5 / render semula; A gagal -> semakan manusia.
Output: kerja/umum/l2-check.csv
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

CFG = {
    'imej_dir': os.environ.get('IMEJ_DIR', 'bank/imej'),
    'l2_csv': os.environ.get('L2C_L2_CSV', 'kerja/umum/l2.csv'),
    'l1_csv': os.environ.get('L2C_L1_CSV', 'kerja/umum/l1.csv'),
    'keluar': os.environ.get('L2C_KELUAR', 'kerja/umum/l2-check.csv'),
    'bersih_dir': os.environ.get('L2C_BERSIH_DIR', 'kerja/umum/bersih'),
    't_yakin': float(os.environ.get('L2C_T_YAKIN', '8.0')),
    't_kata': float(os.environ.get('L2C_T_KATA', '0.85')),
    't_aksara': float(os.environ.get('L2C_T_AKSARA', '0.90')),
    't_math': float(os.environ.get('L2C_T_MATH', '0.85')),
    't_kontras': float(os.environ.get('L2C_T_KONTRAS', '0.75')),
    't_latar_maks': float(os.environ.get('L2C_T_LATAR_MAKS', '1.05')),
}
LAJUR = ['fail', 'langkah', 'a_lulus', 'b_lulus', 'lulus', 'cadangan', 'nota',
         'cerah_lama', 'cerah_baru', 'latar_sd_lama', 'latar_sd_baru',
         'kontras_lama', 'kontras_baru', 'senget_lama', 'senget_baru',
         'kata_lama', 'kata_baru', 'yakin_lama', 'yakin_baru',
         'aksara_lama', 'aksara_baru', 'math_lama', 'math_baru',
         'wm_ocr_lama', 'wm_ocr_baru']
MATH = re.compile(r'[0-9=+\-*/^%<>≤≥√÷×]')
FILTER_RE = re.compile(
    r'camscanner|https?://|www\.|spmpaper|\bjoin\b|\bspm\b|\bstudy\b|\bgroup\b|'
    r'\bfollow\b|\bsubscribe\b|t\.me|wa\.me|whatsapp|telegram|'
    r'lihat|\bhalaman\b|\bsebelah\b')


def tesseract_teks(laluan):
    env = dict(os.environ, OMP_THREAD_LIMIT='1')
    r = subprocess.run(['tesseract', laluan, '-', '--psm', '3', 'tsv'],
                       capture_output=True, text=True, env=env)
    kata, conf, teks, isi = 0, [], [], []
    for baris in r.stdout.splitlines()[1:]:
        p = baris.split('\t')
        if len(p) < 12:
            continue
        t = p[11].strip()
        if not t:
            continue
        try:
            c = float(p[10])
        except ValueError:
            c = 0.0
        # buang kata watermark/promo dari perbandingan (L2 memang buangnya)
        if FILTER_RE.search(t.lower()):
            continue
        if c >= 0:
            kata += 1
            conf.append(c)
        teks.append(t)
        # token 1 aksara (label rajah/noise OCR) tidak dikira untuk aksara/math
        if len(re.sub(r'[^A-Za-z0-9]', '', t)) >= 2:
            isi.append(t)
    penuh = ' '.join(teks).lower()
    isi_penuh = ' '.join(isi)
    aksara = sum(1 for ch in isi_penuh if ch.isalnum())
    math = len(MATH.findall(isi_penuh))
    wm = sum(1 for k in metrik.KATA_WM if k in penuh)
    return {'kata': kata, 'yakin': round(sum(conf) / len(conf), 2) if conf else 0.0,
            'aksara': aksara, 'math': math, 'wm': wm, 'teks': penuh}


def semak(rel, langkah, l1):
    asal = os.path.join(metrik.AKAR, CFG['imej_dir'], rel)
    bersih = os.path.join(metrik.AKAR, CFG['bersih_dir'], rel)
    if not os.path.exists(bersih):
        return None
    mo = metrik.ukur(asal, '')
    mb = metrik.ukur(bersih, '')
    to = tesseract_teks(asal)
    tb = tesseract_teks(bersih)
    langkah = set(x for x in langkah.split(',') if x)
    nota, a_ok, b_ok = [], True, True

    if any(x.startswith('rata') for x in langkah):
        if (mb['latar_sd'] > mo['latar_sd'] * 1.10 + 0.001
                and mb['latar_sd'] > 0.025):
            a_ok = False
            nota.append('latar_sd_naik')
        # rata sengaja mencerahkan latar (level 0..putih%); cerah min turun sikit = normal
        if mb['cerah'] < mo['cerah'] - 0.03:
            a_ok = False
            nota.append('cerah_turun')
        # buang promo/watermark menurunkan std-dev global (teks hitam dibuang); B jaga keterbacaan
        if (mo['kontras'] > 0 and mb['kontras'] < mo['kontras'] * CFG['t_kontras']
                and not any(x.startswith('wm') for x in langkah)):
            a_ok = False
            nota.append('kontras_jatuh')
        if not (0.97 <= mb['latar_cerah'] <= CFG['t_latar_maks']):
            a_ok = False
            nota.append('latar_cerah_luar')
    if any(x.startswith('wm') for x in langkah):
        if tb['wm'] > to['wm']:
            a_ok = False
            nota.append('wm_bertambah')
        elif tb['wm'] > 0 and tb['wm'] >= to['wm']:
            a_ok = False
            nota.append('wm_masih_ada')
    if any(x.startswith('deskew') for x in langkah):
        if mb['senget'] > max(mo['senget'], 0.5) + 0.2:
            a_ok = False
            nota.append('senget_tidak_membaik')
    if any(x.startswith('merah') for x in langkah):
        if mb['dakwat_merah'] > mo['dakwat_merah'] + 0.0005:
            a_ok = False
            nota.append('merah_bertambah')

    if to['kata'] >= 3:
        if tb['kata'] < to['kata'] * CFG['t_kata']:
            b_ok = False
            nota.append(f'kata_{to["kata"]}->{tb["kata"]}')
        if tb['aksara'] < to['aksara'] * CFG['t_aksara']:
            b_ok = False
            nota.append(f'aksara_{to["aksara"]}->{tb["aksara"]}')
        if tb['yakin'] < to['yakin'] - CFG['t_yakin']:
            b_ok = False
            nota.append(f'yakin_{to["yakin"]}->{tb["yakin"]}')
        if tb['math'] < to['math'] * CFG['t_math']:
            b_ok = False
            nota.append(f'math_{to["math"]}->{tb["math"]}')

    if (not a_ok and b_ok and set(nota) == {'kontras_jatuh'}
            and to['kata'] >= 3 and mb['latar_sd'] < mo['latar_sd']):
        # Ratakan latar menurunkan std-dev global; B lulus + latar lebih sekata = kesan pembersihan
        a_ok = True
        nota.remove('kontras_jatuh')

    lulus = a_ok and b_ok
    if lulus:
        cadangan = 'L3'
    elif a_ok and not b_ok:
        cadangan = 'ppocr_v5_atau_render'
    else:
        cadangan = 'semak_manusia'
    return {
        'fail': rel, 'langkah': '|'.join(langkah), 'a_lulus': int(a_ok),
        'b_lulus': int(b_ok), 'lulus': int(lulus), 'cadangan': cadangan,
        'nota': ';'.join(nota),
        'cerah_lama': mo['cerah'], 'cerah_baru': mb['cerah'],
        'latar_sd_lama': mo['latar_sd'], 'latar_sd_baru': mb['latar_sd'],
        'kontras_lama': mo['kontras'], 'kontras_baru': mb['kontras'],
        'senget_lama': mo['senget'], 'senget_baru': mb['senget'],
        'kata_lama': to['kata'], 'kata_baru': tb['kata'],
        'yakin_lama': to['yakin'], 'yakin_baru': tb['yakin'],
        'aksara_lama': to['aksara'], 'aksara_baru': tb['aksara'],
        'math_lama': to['math'], 'math_baru': tb['math'],
        'wm_ocr_lama': to['wm'], 'wm_ocr_baru': tb['wm'],
    }


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--semua', action='store_true')
    ap.add_argument('--sampel', action='store_true')
    ap.add_argument('--fail', action='append', default=[])
    ap.add_argument('--kertas', default='')
    args = ap.parse_args()
    print('L2-check CFG:', {k: CFG[k] for k in ('l2_csv', 'keluar', 't_kata',
                                                 't_aksara', 't_math', 't_kontras',
                                                 't_yakin', 't_latar_maks')}, flush=True)
    def baca(p, kunci):
        fp = os.path.join(metrik.AKAR, p)
        if not os.path.exists(fp):
            return {}
        with open(fp, newline='', encoding='utf-8') as f:
            return {r[kunci]: r for r in csv.DictReader(f)}
    l2 = baca(CFG['l2_csv'], 'fail')
    l1 = baca(CFG['l1_csv'], 'fail')
    if args.sampel:
        import contact_sampel
        senarai = [rel for rel, _ in contact_sampel.SAMPEL]
    elif args.fail:
        senarai = [x.replace('bank/imej/', '').lstrip('/') for x in args.fail]
    elif args.kertas:
        senarai = sorted(k for k in l2 if args.kertas in k)
    elif args.semua:
        senarai = sorted(l2.keys())
    else:
        raise SystemExit('pilih --sampel, --fail, --kertas atau --semua')
    rows = []
    for rel in senarai:
        r2 = l2.get(rel)
        if not r2:
            print('tiada L2:', rel)
            continue
        r = semak(rel, r2['langkah'], l1.get(rel, {}))
        if not r:
            continue
        rows.append(r)
        print(f"[{'OK' if r['lulus'] else '--'}] {rel}: {r['cadangan']}"
              + (f" ({r['nota']})" if r['nota'] else ''), flush=True)
    k = metrik.kunci_fail(CFG['keluar'])
    try:
        metrik.simpan_merge(CFG['keluar'], rows, LAJUR)
    finally:
        k.close()
    print('siap:', CFG['keluar'], len(rows), 'baris')


if __name__ == '__main__':
    main()
