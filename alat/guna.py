"""Bina bank/unit-guna.csv — subset bank yang boleh dipasang ke web.

Peraturan: buang unit yang jawapannya tidak diketahui langsung (`jawapan` bukan
A/B/C/D dan bukan `ada_skema`). Unit sebegitu tidak boleh disemak oleh pelajar,
jadi tidak masuk bank web.

Guna:
    python3 alat/guna.py            # lapor sahaja
    python3 alat/guna.py --buat     # tulis bank/unit-guna.csv
"""
import argparse
import csv
import os

ALAT = os.path.dirname(os.path.abspath(__file__))
AKAR = os.path.dirname(ALAT)

CFG = {
    'masuk': os.environ.get('GUNA_MASUK', f'{AKAR}/bank/unit.csv'),
    'keluar': os.environ.get('GUNA_KELUAR', f'{AKAR}/bank/unit-guna.csv'),
    'huruf': set(os.environ.get('GUNA_HURUF', 'A,B,C,D').split(',')),
    'jawapan_sah': {'ada_skema'},
}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--buat', action='store_true')
    a = ap.parse_args()

    baris = list(csv.DictReader(open(CFG['masuk'], encoding='utf-8')))
    if not baris:
        print(f'{CFG["masuk"]} kosong')
        return
    sah = CFG['huruf'] | CFG['jawapan_sah']
    guna = [r for r in baris if (r.get('jawapan') or '').strip() in sah]
    buang = [r for r in baris if r not in guna]

    print(f'{CFG["masuk"]}: {len(baris)} unit')
    print(f'  masuk  : {len(guna)}')
    print(f'  dibuang: {len(buang)} (jawapan tiada)')
    if not a.buat:
        print('(lapor sahaja — guna --buat untuk tulis)')
        return

    with open(CFG['keluar'], 'w', newline='', encoding='utf-8') as f:
        w = csv.DictWriter(f, fieldnames=list(baris[0].keys()))
        w.writeheader()
        w.writerows(guna)
    print(f'{CFG["keluar"]} ditulis: {len(guna)} unit')


if __name__ == '__main__':
    main()
