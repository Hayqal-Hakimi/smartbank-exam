#!/usr/bin/env python3
"""Fasa umum — profil kualiti imej + latar sekata putih.

    python3 alat/umum/imej.py profil --semua
    python3 alat/umum/imej.py profil --kertas 1801-kertas-2
    python3 alat/umum/imej.py bersih --kertas 1801-kertas-2
    python3 alat/umum/imej.py bersih --semua

Profil (baca sahaja): satu baris per halaman -> kerja/umum/profil-imej.csv
  + ringkasan per kertas -> kerja/umum/profil-kertas.csv
  Metrik: ketajaman (Laplacian sd), cerah/kontras, latar (mean/sd selepas
  closing), senget darjah, warna kuat, dakwat merah/biru, kata watermark
  (dari OCR sedia ada). Label: kabur, kotor, senget, calon_screenshot,
  berwarna, contengan, watermark.

Bersih: buang cahaya latar tidak sekata (bahagi dengan anggaran latar dari
closing + blur), regangkan putih ke 100%. Tulis ke kerja/umum/bersih/<rel>
(imej asal bank/imej TIDAK diubah). Kualiti JPEG 72.
"""
import argparse
import csv
import os
import re
import subprocess
from concurrent.futures import ThreadPoolExecutor

AKAR = os.environ.get('SMARTBANK_AKAR', os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
IMEJ = os.path.join(AKAR, os.environ.get('IMEJ_DIR', 'bank/imej'))
OCR = os.path.join(AKAR, 'kerja/ocr')
KELUAR_PROFIL = os.path.join(AKAR, os.environ.get('IMEJ_PROFIL', 'kerja/umum/profil-imej.csv'))
KELUAR_KERTAS = os.path.join(AKAR, os.environ.get('IMEJ_PROFIL_KERTAS', 'kerja/umum/profil-kertas.csv'))
KELUAR_BERSIH = os.path.join(AKAR, os.environ.get('IMEJ_BERSIH', 'kerja/umum/bersih'))
PEKERJA = int(os.environ.get('IMEJ_PEKERJA', '4'))
KUALITI = int(os.environ.get('IMEJ_KUALITI', '72'))
LEVEL_PUTIH = os.environ.get('IMEJ_LEVEL_PUTIH', '94')
# Ambang label (boleh ubah ikut env selepas semakan sampel)
T_TAJAM = float(os.environ.get('IMEJ_T_TAJAM', '0.010'))
T_CERAH = float(os.environ.get('IMEJ_T_CERAH', '0.96'))
T_LATAR_SD = float(os.environ.get('IMEJ_T_LATAR_SD', '0.025'))
T_ISI = float(os.environ.get('IMEJ_T_ISI', '0.90'))
T_SENGET = float(os.environ.get('IMEJ_T_SENGET', '0.5'))
T_WARNA = float(os.environ.get('IMEJ_T_WARNA', '0.01'))
T_CONTENGAN = float(os.environ.get('IMEJ_T_CONTENGAN', '0.002'))
KATA_WM = tuple(x.strip() for x in os.environ.get(
    'IMEJ_KATA_WM',
    'spmpaper,whatsapp,wa.me,t.me,telegram,camscanner,facebook,fb.com,'
    'youtube,cikgu,kumpulan,watermark,join,subscribe'
).split(',') if x.strip())
LAJUR = ['fail', 'sumber', 'kertas', 'halaman', 'lebar', 'tinggi', 'nisbah',
         'cerah', 'kontras', 'tajam', 'latar_cerah', 'latar_sd', 'senget',
         'warna', 'warna_kuat', 'dakwat_merah', 'dakwat_biru', 'wm_kata', 'label']


def magick(*args):
    r = subprocess.run(['magick', *args], capture_output=True, text=True)
    return r.stdout.strip() if r.returncode == 0 else ''


def ocr_halaman(sumber, stem, hal):
    p = os.path.join(OCR, sumber, 'soalan', stem, f'p-{hal:04d}.txt')
    return open(p, errors='ignore').read().lower() if os.path.exists(p) else ''


def ukur(fail_rel):
    laluan = os.path.join(IMEJ, fail_rel)
    bagian = fail_rel.split(os.sep)
    sumber, stem, nama_fail = bagian[0], bagian[1], bagian[-1]
    kertas = f'{sumber}/{stem}'
    hal = int(re.sub(r'\D', '', os.path.splitext(nama_fail)[0]) or 0)
    dim = magick(laluan, '-format', '%w %h', 'info:').split()
    w, h = (int(dim[0]), int(dim[1])) if len(dim) == 2 else (0, 0)
    ab = float(w) / h if h else 0.0
    g = magick(laluan, '-colorspace', 'gray', '-format', '%[fx:mean] %[fx:standard_deviation]', 'info:').split()
    cerah, kontras = (float(g[0]), float(g[1])) if len(g) == 2 else (0.0, 0.0)
    t = magick(laluan, '-resize', '50%', '-colorspace', 'gray',
               '-define', 'convolve:scale=!', '-morphology', 'Convolve', 'Laplacian:0',
               '-format', '%[fx:standard_deviation]', 'info:')
    tajam = float(t) if t else 0.0
    b = magick(laluan, '-resize', '25%', '-colorspace', 'gray',
               '-morphology', 'Close', 'Disk:9', '-format', '%[fx:mean] %[fx:standard_deviation]', 'info:').split()
    latar_cerah, latar_sd = (float(b[0]), float(b[1])) if len(b) == 2 else (0.0, 0.0)
    s = magick(laluan, '-resize', '50%', '-background', 'white', '-deskew', '40%',
               '-format', '%[deskew:angle]', 'info:')
    try:
        senget = abs(float(s))
    except ValueError:
        senget = -1.0
    warna = magick(laluan, '-resize', '25%', '-colorspace', 'HSL', '-channel', 'G',
                   '-separate', '+channel', '-format', '%[fx:mean]', 'info:')
    warna = float(warna) if warna else 0.0
    wk = magick(laluan, '-resize', '25%', '-colorspace', 'HSL', '-channel', 'G',
                '-separate', '+channel', '-threshold', '30%', '-format', '%[fx:mean]', 'info:')
    warna_kuat = float(wk) if wk else 0.0
    merah = magick(laluan, '-resize', '25%', '-colorspace', 'sRGB', '-fx',
                   '(r-g>0.10 && r-b>0.10) ? 1 : 0', '-format', '%[fx:mean]', 'info:')
    dakwat_merah = float(merah) if merah else 0.0
    biru = magick(laluan, '-resize', '25%', '-colorspace', 'sRGB', '-fx',
                  '(b-r>0.10 && b-g>0.05) ? 1 : 0', '-format', '%[fx:mean]', 'info:')
    dakwat_biru = float(biru) if biru else 0.0
    teks = ocr_halaman(sumber, stem, hal)
    wm_kata = sum(1 for k in KATA_WM if k and k in teks)

    label = []
    if tajam < T_TAJAM:
        label.append('kabur')
    if cerah < T_CERAH or latar_sd > T_LATAR_SD:
        label.append('kotor')
    if senget > T_SENGET:
        label.append('senget')
    if latar_sd < 0.004 and cerah > 0.97 and warna_kuat > 0.02:
        label.append('calon_screenshot')
    if warna_kuat > T_WARNA:
        label.append('berwarna')
    if dakwat_merah > T_CONTENGAN or dakwat_biru > T_CONTENGAN:
        label.append('contengan')
    if wm_kata:
        label.append('watermark')
    return {
        'fail': fail_rel, 'sumber': sumber, 'kertas': kertas, 'halaman': hal,
        'lebar': w, 'tinggi': h, 'nisbah': round(ab, 3),
        'cerah': round(cerah, 4), 'kontras': round(kontras, 4),
        'tajam': round(tajam, 5), 'latar_cerah': round(latar_cerah, 4),
        'latar_sd': round(latar_sd, 5), 'senget': round(senget, 3),
        'warna': round(warna, 4), 'warna_kuat': round(warna_kuat, 4),
        'dakwat_merah': round(dakwat_merah, 5), 'dakwat_biru': round(dakwat_biru, 5),
        'wm_kata': wm_kata, 'label': ','.join(label),
    }


def senarai_fail(had=0, kertas=''):
    hasil = []
    for akar, _, fail in os.walk(IMEJ):
        for f in sorted(fail):
            if not f.lower().endswith(('.jpg', '.jpeg', '.png')):
                continue
            rel = os.path.relpath(os.path.join(akar, f), IMEJ)
            if kertas and kertas not in rel:
                continue
            hasil.append(rel)
    hasil.sort()
    return hasil[:had] if had else hasil


def tulis_csv(path, lajur, rows):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w', newline='', encoding='utf-8') as f:
        w = csv.DictWriter(f, fieldnames=lajur)
        w.writeheader()
        w.writerows(rows)


def ringkaskan(rows):
    peta = {}
    for r in rows:
        d = peta.setdefault(r['kertas'], {
            'kertas': r['kertas'], 'halaman': 0, 'kabur': 0, 'kotor': 0, 'senget': 0,
            'calon_screenshot': 0, 'berwarna': 0, 'contengan': 0, 'watermark': 0,
            '_tajam': [], '_cerah': []})
        d['halaman'] += 1
        for k in ('kabur', 'kotor', 'senget', 'calon_screenshot', 'berwarna', 'contengan', 'watermark'):
            if k in r['label'].split(','):
                d[k] += 1
        d['_tajam'].append(r['tajam'])
        d['_cerah'].append(r['cerah'])
    out = []
    for d in sorted(peta.values(), key=lambda x: x['kertas']):
        out.append({
            'kertas': d['kertas'], 'halaman': d['halaman'], 'kabur': d['kabur'],
            'kotor': d['kotor'], 'senget': d['senget'],
            'calon_screenshot': d['calon_screenshot'], 'berwarna': d['berwarna'],
            'contengan': d['contengan'], 'watermark': d['watermark'],
            'tajam_min': round(min(d['_tajam']), 5),
            'cerah_min': round(min(d['_cerah']), 4),
        })
    return out


def profil(args):
    fail = senarai_fail(args.had, args.kertas)
    print(f'profil: {len(fail)} halaman', flush=True)
    rows = []
    with ThreadPoolExecutor(max_workers=PEKERJA) as ex:
        for i, r in enumerate(ex.map(ukur, fail), 1):
            rows.append(r)
            if i % 50 == 0 or i == len(fail):
                print(f'  {i}/{len(fail)}', flush=True)
    tulis_csv(KELUAR_PROFIL, LAJUR, rows)
    out = ringkaskan(rows)
    lajur_k = list(out[0].keys()) if out else ['kertas']
    tulis_csv(KELUAR_KERTAS, lajur_k, out)
    print(f'siap: {KELUAR_PROFIL} ({len(rows)} baris), {KELUAR_KERTAS} ({len(out)} kertas)')


def bersih_satu(fail_rel):
    masuk = os.path.join(IMEJ, fail_rel)
    keluar = os.path.join(KELUAR_BERSIH, fail_rel)
    os.makedirs(os.path.dirname(keluar), exist_ok=True)
    dim = magick(masuk, '-format', '%w %h', 'info:').split()
    if len(dim) != 2:
        return None
    w, h = int(dim[0]), int(dim[1])
    jejari = max(4, round(min(w, h) * 0.011))
    bg = f'+clone -resize 25% -colorspace gray -morphology Close Disk:{jejari} -resize {w}x{h}! -blur 0x10'
    r = subprocess.run(
        ['magick', masuk, '(', *bg.split(), ')', '-compose', 'Divide', '-composite',
         '-level', f'0%,{LEVEL_PUTIH}%', '-quality', str(KUALITI), keluar],
        capture_output=True, text=True)
    if r.returncode != 0:
        return {'fail': fail_rel, 'ok': 0, 'sebab': r.stderr.strip()[-100:]}
    cerah_lama = float(magick(masuk, '-colorspace', 'gray', '-format', '%[fx:mean]', 'info:') or 0)
    cerah_baru = float(magick(keluar, '-colorspace', 'gray', '-format', '%[fx:mean]', 'info:') or 0)
    return {'fail': fail_rel, 'ok': 1, 'cerah_lama': round(cerah_lama, 4),
            'cerah_baru': round(cerah_baru, 4)}


def bersih(args):
    fail = senarai_fail(args.had, args.kertas)
    print(f'bersih: {len(fail)} halaman -> {KELUAR_BERSIH}', flush=True)
    hasil = []
    with ThreadPoolExecutor(max_workers=PEKERJA) as ex:
        for i, r in enumerate(ex.map(bersih_satu, fail), 1):
            if r:
                hasil.append(r)
            if i % 50 == 0 or i == len(fail):
                print(f'  {i}/{len(fail)}', flush=True)
    berjaya = [r for r in hasil if r['ok']]
    lapor = os.path.join(AKAR, 'kerja/umum/bersih-laporan.csv')
    os.makedirs(os.path.dirname(lapor), exist_ok=True)
    with open(lapor, 'w', newline='', encoding='utf-8') as f:
        w = csv.DictWriter(f, fieldnames=['fail', 'ok', 'cerah_lama', 'cerah_baru', 'sebab'])
        w.writeheader()
        for r in hasil:
            w.writerow({k: r.get(k, '') for k in w.fieldnames})
    print(f'siap: {len(berjaya)}/{len(fail)} berjaya, laporan {lapor}')
    if berjaya:
        lama = sum(r['cerah_lama'] for r in berjaya) / len(berjaya)
        baru = sum(r['cerah_baru'] for r in berjaya) / len(berjaya)
        print(f'purata cerah latar: {lama:.4f} -> {baru:.4f}')


def main():
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest='cmd', required=True)
    for nama in ('profil', 'bersih'):
        p = sub.add_parser(nama)
        p.add_argument('--semua', action='store_true')
        p.add_argument('--had', type=int, default=0)
        p.add_argument('--kertas', default='')
    args = ap.parse_args()
    if args.cmd == 'profil':
        profil(args)
    else:
        bersih(args)


if __name__ == '__main__':
    main()
