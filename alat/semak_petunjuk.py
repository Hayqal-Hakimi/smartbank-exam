#!/usr/bin/env python3
"""Semak `alat/petunjuk-math.yaml` (leksikon petunjuk) sebelum ia dipakai.

    python3 alat/semak_petunjuk.py            # semak skema + liputan
    python3 alat/semak_petunjuk.py --skor     # + skor contoh ke atas bab.csv

Keluar bukan-sifar kalau skema gagal: 19 kod tepat, `petunjuk` >= 8 entri,
berat 1-3, tiada frasa berganda. Ini sempadan kepercayaan — fail itu ditulis
ejen lain, bukan kita.
"""
import argparse
import csv
import os
import re
import sys

import yaml

ALAT = os.path.dirname(os.path.abspath(__file__))
PETUNJUK = f'{ALAT}/petunjuk-math.yaml'
KAMUS = f'{ALAT}/kamus-math.yaml'
KERJA = f'{os.path.dirname(ALAT)}/kerja'
MIN_ENTRI = 8
BERAT = (1, 2, 3)


def kod_wajib():
    with open(KAMUS, encoding='utf-8') as f:
        kod = list(yaml.safe_load(f))
    return kod + ['T1-T3']


def semak(data):
    """Pulangkan senarai ralat skema (kosong = lulus)."""
    ralat = []
    perlu = kod_wajib()
    ada = list(data)
    for k in perlu:
        if k not in ada:
            ralat.append(f'kod hilang: {k}')
    for k in ada:
        if k not in perlu:
            ralat.append(f'kod tidak dijangka: {k}')
            continue
        v = data[k] or {}
        if not str(v.get('nama', '')).strip():
            ralat.append(f'{k}: nama kosong')
        p = v.get('petunjuk') or []
        if len(p) < MIN_ENTRI:
            ralat.append(f'{k}: petunjuk {len(p)} < {MIN_ENTRI}')
        frasa = set()
        for item in p:
            if not (isinstance(item, (list, tuple)) and len(item) == 2):
                ralat.append(f'{k}: entri bukan [frasa, berat]: {item!r}')
                continue
            teks, berat = item
            if not str(teks).strip():
                ralat.append(f'{k}: frasa kosong')
            if berat not in BERAT:
                ralat.append(f'{k}: berat {berat!r} bukan {BERAT}')
            if str(teks).lower() in frasa:
                ralat.append(f'{k}: frasa berganda {teks!r}')
            frasa.add(str(teks).lower())
        t = v.get('tolak')
        if t is not None and not isinstance(t, list):
            ralat.append(f'{k}: tolak mesti senarai')
    return ralat


def pola_kata(k):
    """Kata pendek mesti sempadan kata: `tan` bukan dalam `tanah`."""
    if len(k) <= 4 and ' ' not in k:
        return r'\b' + re.escape(k) + r'\b'
    return re.escape(k)


def kira_skor(teks, data):
    """Skor setiap kod pada teks soalan (huruf kecil) — satu sumber, boleh audit.

    Frasa panjang diutamakan supaya `kos 30` menang atas `kos`.

    shortcut: `tolak` dalam leksikon tidak dipakai. Diukur 14 Dis pada 4,342 unit:
    sebagai penapis awal ia mengubah **0** skor (unit,kod); sebagai penapis selepas
    petunjuk ia mustahil berkesan (petunjuk sudah dikeluarkan lebih dahulu). Senarai
    `tolak` dikekalkan sebagai dokumentasi; naik taraf bila ada bukti ia perlu.
    """
    s = {}
    for kod, v in data.items():
        t = teks
        jumlah = 0
        for i, (frasa, berat) in enumerate(sorted(v.get('petunjuk') or [],
                                                 key=lambda x: -len(str(x[0])))):
            t, bil = re.subn(pola_kata(str(frasa).lower()), f' \x00{i} ', t)
            jumlah += berat * bil
        if jumlah:
            s[kod] = jumlah
    return s


def skor(data, had=500):
    """Berapa unit jelas / seri / tiada isyarat pada teks soalan (bukan halaman)."""
    sys.path.insert(0, ALAT)
    import agih
    import tag_model as T

    rows = list(csv.DictReader(open(f'{KERJA}/boundary.csv', newline='',
                                    encoding='utf-8')))[:had]
    peta = {}
    for r in rows:
        src, nama = r['kertas'].split('/', 1)
        stem = os.path.splitext(nama)[0]
        d = peta.setdefault((src, stem), {})
        no = int(r['unit_id'].rsplit('#', 1)[-1])
        for h in agih.halaman_set(r['halaman']):
            d.setdefault(h, set()).add(no)
    cache, kira = {}, {'jelas': 0, 'seri': 0, 'tiada': 0}
    for r in rows:
        src, nama = r['kertas'].split('/', 1)
        stem = os.path.splitext(nama)[0]
        teks = T.teks_unit(src, stem, r['halaman'], cache,
                           int(r['unit_id'].rsplit('#', 1)[-1]),
                           peta.get((src, stem), {})).lower()
        s = kira_skor(teks, data)
        if not s:
            kira['tiada'] += 1
        elif len(s) > 1 and sorted(s.values())[-1] == sorted(s.values())[-2]:
            kira['seri'] += 1
        else:
            kira['jelas'] += 1
    return kira


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--fail', default=PETUNJUK)
    ap.add_argument('--skor', action='store_true')
    args = ap.parse_args()
    if not os.path.exists(args.fail):
        print(f'tiada fail: {args.fail}')
        return 2
    with open(args.fail, encoding='utf-8') as f:
        data = yaml.safe_load(f) or {}
    ralat = semak(data)
    if ralat:
        print(f'GAGAL: {len(ralat)} ralat')
        for r in ralat[:20]:
            print('  ' + r)
        return 1
    n = sum(len(v.get('petunjuk') or []) for v in data.values())
    print(f'LULUS: {len(data)} kod, {n} petunjuk')
    if args.skor:
        print('skor', skor(data))
    return 0


if __name__ == '__main__':
    sys.exit(main())
