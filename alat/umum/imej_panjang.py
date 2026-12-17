#!/usr/bin/env python3
"""Laluan imej — cantum halaman unit jadi satu imej panjang.

    python3 alat/umum/imej_panjang.py --unit 'edu:1733-paper-1#6'
    python3 alat/umum/imej_panjang.py --kertas MPSM --paksa
    python3 alat/umum/imej_panjang.py --semua

Halaman unit diambil dari bank/unit.csv (lajur imej, dipisah ';'), ikut urutan.
Halaman sama yang berulang bersebelahan didedup (A,A,A,B -> A,B; A,B,A kekal).
Sumber halaman: hasil L2 kerja/umum/bersih/<rel> jika ada, else bank/imej/<rel>.
Output: bank/imej-panjang/<sumber>/<stem>/<unit_sehat>.jpg
Log: kerja/umum/imej-panjang.csv
Resume: output wujud, tidak lebih lama daripada input, dan log ok=1 -> langkau.
"""
import argparse
import csv
import os
import re
import shutil
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import metrik

AKAR = metrik.AKAR


def _laluan(v):
    return v if os.path.isabs(v) else os.path.join(AKAR, v)


CFG = {
    'unit_csv': os.environ.get('IMEJP_UNIT_CSV', 'bank/unit.csv'),
    'imej_dir': os.environ.get('IMEJ_DIR', 'bank/imej'),
    'bersih_dir': os.environ.get('L2_KELUAR', 'kerja/umum/bersih'),
    'keluar_dir': os.environ.get('IMEJP_KELUAR_DIR', 'bank/imej-panjang'),
    'log': os.environ.get('IMEJP_LOG', 'kerja/umum/imej-panjang.csv'),
    'kualiti': int(os.environ.get('IMEJP_KUALITI', '85')),
}
LAJUR = ['unit_id', 'fail', 'keluar', 'lebar', 'tinggi', 'halaman', 'sumber',
         'ok', 'masa', 'nota', 'halaman_input', 'halaman_dedua']


def magick(*args):
    r = subprocess.run(['magick', *args], capture_output=True, text=True)
    if r.returncode != 0:
        raise RuntimeError((r.stderr or '').strip()[-200:])
    return r.stdout.strip()


def nama_folder(unit_id):
    return re.sub(r'[^A-Za-z0-9#-]+', '-', unit_id).strip('-')


def baca_log(laluan):
    fp = _laluan(laluan)
    if not os.path.exists(fp):
        return {}
    with open(fp, newline='', encoding='utf-8') as f:
        return {r['unit_id']: r for r in csv.DictReader(f) if r.get('unit_id')}


def input_unit(row):
    """(senarai laluan input, sumber, nota, jumlah halaman asal) bagi satu unit."""
    imej = [x.strip() for x in (row.get('imej') or '').split(';') if x.strip()]
    if not imej:
        return [], 'tiada', 'tiada_imej', 0
    imej = [x[5:] if x.startswith('imej/') else x for x in imej]
    jumlah_asal = len(imej)
    unik = []
    for rel in imej:
        if not unik or unik[-1] != rel:
            unik.append(rel)
    masuk, sumber, hilang = [], set(), []
    for rel in unik:
        bersih = os.path.join(_laluan(CFG['bersih_dir']), rel)
        asal = os.path.join(_laluan(CFG['imej_dir']), rel)
        if os.path.exists(bersih):
            masuk.append(bersih)
            sumber.add('bersih')
        elif os.path.exists(asal):
            masuk.append(asal)
            sumber.add('asal')
        else:
            hilang.append(rel)
    if hilang:
        return [], 'hilang', 'imej_hilang:' + ','.join(hilang[:3]), jumlah_asal
    return masuk, '+'.join(sorted(sumber)), '', jumlah_asal


def proses_satu(row, paksa=False, log_sedia=None):
    unit_id = row['unit_id']
    masuk, sumber, nota_hilang, jumlah_asal = input_unit(row)
    if not masuk:
        return {'unit_id': unit_id, 'fail': unit_id, 'keluar': '', 'lebar': 0,
                'tinggi': 0, 'halaman': 0, 'sumber': sumber, 'ok': 0,
                'masa': 0.0, 'nota': nota_hilang,
                'halaman_input': jumlah_asal, 'halaman_dedua': 0}
    kertas = row.get('kertas', '')
    bagian = kertas.split('/', 1)
    sumber_folder = bagian[0] if bagian else 'lain'
    stem = os.path.splitext(bagian[1])[0] if len(bagian) > 1 else ''
    keluar = os.path.join(_laluan(CFG['keluar_dir']), sumber_folder, stem,
                          nama_folder(unit_id) + '.jpg')
    t0 = time.time()
    if not paksa and log_sedia:
        lama = log_sedia.get(unit_id)
        if lama and lama.get('ok') == '1' and os.path.exists(keluar) and os.path.getsize(keluar) > 0:
            dedua_sah = (len(masuk) == jumlah_asal or
                         (lama.get('halaman_input') == str(jumlah_asal) and
                          lama.get('halaman_dedua') == str(len(masuk))))
            mtime_masuk = max(os.path.getmtime(p) for p in masuk)
            if dedua_sah and os.path.getmtime(keluar) >= mtime_masuk:
                return None
    os.makedirs(os.path.dirname(keluar), exist_ok=True)
    tmp = keluar + f'.tmp-{os.getpid()}.jpg'
    try:
        if len(masuk) == 1:
            shutil.copyfile(masuk[0], tmp)
        else:
            dim = []
            for p in masuk:
                w, h = magick(p, '-format', '%w %h', 'info:').split()
                dim.append((int(w), int(h)))
            lebar = max(d[0] for d in dim)
            magick(*masuk, '-resize', f'{lebar}x>', '-background', 'white',
                   '-gravity', 'center', '-append', '-strip',
                   '-quality', str(CFG['kualiti']), tmp)
        os.replace(tmp, keluar)
        w, h = magick(keluar, '-format', '%w %h', 'info:').split()
        return {'unit_id': unit_id, 'fail': unit_id,
                'keluar': os.path.relpath(keluar, AKAR),
                'lebar': int(w), 'tinggi': int(h), 'halaman': len(masuk),
                'sumber': sumber, 'ok': 1, 'masa': round(time.time() - t0, 2),
                'nota': '', 'halaman_input': jumlah_asal,
                'halaman_dedua': len(masuk)}
    except Exception as e:
        try:
            if os.path.exists(tmp):
                os.remove(tmp)
        except OSError:
            pass
        return {'unit_id': unit_id, 'fail': unit_id,
                'keluar': os.path.relpath(keluar, AKAR), 'lebar': 0, 'tinggi': 0,
                'halaman': len(masuk), 'sumber': sumber, 'ok': 0,
                'masa': round(time.time() - t0, 2),
                'nota': str(e)[-160:], 'halaman_input': jumlah_asal,
                'halaman_dedua': len(masuk)}


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--semua', action='store_true')
    ap.add_argument('--unit', action='append', default=[])
    ap.add_argument('--kertas', default='')
    ap.add_argument('--had', type=int, default=0)
    ap.add_argument('--paksa', action='store_true')
    for k in ('unit_csv', 'imej_dir', 'bersih_dir', 'keluar_dir', 'log', 'kualiti'):
        ap.add_argument('--' + k.replace('_', '-'), dest='cfg_' + k, default=None)
    args = ap.parse_args()
    for k in ('unit_csv', 'imej_dir', 'bersih_dir', 'keluar_dir', 'log', 'kualiti'):
        v = getattr(args, 'cfg_' + k)
        if v is not None:
            CFG[k] = int(v) if k == 'kualiti' else v
    print('IMEJ-PANJANG CFG:', {k: CFG[k] for k in ('unit_csv', 'imej_dir',
                                                    'bersih_dir', 'keluar_dir',
                                                    'log', 'kualiti')}, flush=True)
    with open(_laluan(CFG['unit_csv']), newline='', encoding='utf-8') as f:
        semua = list(csv.DictReader(f))
    if args.unit:
        pilih_set = set(args.unit)
        rows = [r for r in semua if r['unit_id'] in pilih_set]
    elif args.kertas:
        rows = [r for r in semua if args.kertas in r.get('kertas', '')]
    elif args.semua:
        rows = semua
    else:
        raise SystemExit('pilih --unit, --kertas atau --semua')
    if args.had:
        rows = rows[:args.had]
    log_sedia = baca_log(CFG['log'])
    hasil = []
    for i, row in enumerate(rows, 1):
        r = proses_satu(row, paksa=args.paksa, log_sedia=log_sedia)
        if r is None:
            continue
        hasil.append(r)
        print(f"  [{i}/{len(rows)}] {r['unit_id']}: "
              + ('OK ' + str(r['halaman']) + 'h ' + f"{r['lebar']}x{r['tinggi']}"
                 if r['ok'] else 'GAGAL ' + r['nota']), flush=True)
    if hasil:
        k = metrik.kunci_fail(CFG['log'])
        try:
            metrik.simpan_merge(CFG['log'], hasil, LAJUR, kunci='unit_id')
        finally:
            k.close()
    print('siap:', CFG['log'], len(hasil), 'baris diproses')


if __name__ == '__main__':
    main()
