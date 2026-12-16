#!/usr/bin/env python3
"""
semak.py — semak kewarasan boundary.csv / bab.csv.

  python3 semak.py                       # ringkasan semua kertas
  python3 semak.py edu/1728-kertas-2     # periksa satu kertas
"""
import csv
import os
import sys
from collections import defaultdict

KERJA = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'kerja')


def baca(nama):
    p = f'{KERJA}/{nama}'
    if not os.path.exists(p):
        sys.exit(f'tiada {p} — jalankan agih.py dahulu')
    with open(p, newline='', encoding='utf-8') as f:
        return list(csv.DictReader(f))


def kumpul(rows):
    g = defaultdict(list)
    for r in rows:
        g[r['kertas']].append(r)
    return g


def main():
    rows = baca('boundary.csv')
    try:
        bab = {r['unit_id']: r for r in baca('bab.csv')}
    except SystemExit:
        bab = {}
    g = kumpul(rows)
    sasar = sys.argv[1] if len(sys.argv) > 1 else None

    tunjuk = {k: v for k, v in g.items() if not sasar or sasar in k}
    print(f'{"kertas":34s} {"unit":>4s} {"markah":>6s} {"0m":>3s} {"semak":>5s} {"halaman":>7s}')
    for k in sorted(tunjuk):
        v = tunjuk[k]
        markah = sum(int(r['markah'] or 0) for r in v)
        kosong = sum(1 for r in v if not int(r['markah'] or 0))
        semak = sum(1 for r in v if r['status'] != 'auto')
        hal = set()
        for r in v:
            f = r['halaman']
            if not f:
                continue
            if '-' in f:
                a, b = f.split('-', 1)
                hal |= set(range(int(a), int(b) + 1))
            else:
                hal.add(int(f))
        print(f'{k:34s} {len(v):4d} {markah:6d} {kosong:3d} {semak:5d} '
              f'{str(len(hal)):>7s}')
        if sasar:
            for r in v:
                b = bab.get(r['unit_id'], {})
                print(f'   [{r["halaman"]:>5s}] {r["markah"]:>2s}m '
                      f'{r["status"]:24s} {b.get("bab_utama", "-"):6s} '
                      f'{b.get("keyakinan", "-"):>4s} {r["unit_id"]}')
    print(f'\njumlah kertas {len(g)} | unit {len(rows)} | '
          f'auto {sum(1 for r in rows if r["status"] == "auto")} | '
          f'semak {sum(1 for r in rows if r["status"] != "auto")}')


if __name__ == '__main__':
    main()
