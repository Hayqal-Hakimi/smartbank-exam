#!/usr/bin/env python3
"""Bina/kekalkan giliran semakan manusia E5 daripada status terminal L4.

Lalai: pratonton stdout sahaja. `--tulis` menulis `kerja/umum/semak-manusia.csv`.
Keputusan/nota/tarikh manusia sedia ada dalam CSV itu dikekalkan semasa bina semula.
"""
import csv
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import larian_semua as L
from metrik import simpan_merge

LAJUR = ['unit_id', 'kertas', 'sebab', 'skor', 'isu', 'halaman_asal', 'fail_html',
         'banding', 'ringkasan', 'keputusan', 'nota', 'tarikh']


def bina():
    l4 = L.baca_rows('kerja/umum/l4.csv')
    l4a = {r['unit_id']: r for r in L.baca_rows('kerja/umum/l4a.csv')}
    l3 = {r['unit_id']: r for r in L.baca_rows('kerja/umum/l3.csv')}
    guna = {r['unit_id']: r for r in L.baca_rows('bank/unit-guna.csv')}
    lama = {r['unit_id']: r for r in L.baca_rows('kerja/umum/semak-manusia.csv')}
    keluar = []
    for r in l4:
        if r.get('tindakan') != 'semak_manusia':
            continue
        uid = r['unit_id']
        a, b, g, t = l4a.get(uid, {}), l3.get(uid, {}), guna.get(uid, {}), lama.get(uid, {})
        sebab = r.get('gagal') or a.get('nota') or a.get('isu') or ''
        keluar.append({
            'unit_id': uid, 'kertas': g.get('kertas', r.get('kertas', '')),
            'sebab': sebab, 'skor': a.get('skor', ''), 'isu': a.get('isu', ''),
            'halaman_asal': g.get('imej', ''), 'fail_html': b.get('fail_html', ''),
            'banding': a.get('gambar_banding', ''),
            'ringkasan': f"lulus_imej={r.get('lulus_imej', '')}; l4a={a.get('tindakan', '')}",
            'keputusan': t.get('keputusan', ''), 'nota': t.get('nota', ''),
            'tarikh': t.get('tarikh', '')})
    return keluar


def main():
    tulis = '--tulis' in sys.argv[1:]
    rows = bina()
    if tulis:
        p = os.path.join(L.AKAR, 'kerja/umum/semak-manusia.csv')
        simpan_merge(p, rows, LAJUR, kunci='unit_id')
    print('giliran semak manusia:', len(rows), '| keputusan kosong:',
          sum(1 for r in rows if not r['keputusan']),
          '| terima_imej/html/tolak:',
          sum(1 for r in rows if r['keputusan'] in ('terima_imej', 'terima_html', 'tolak')))
    for r in rows:
        print(' ', r['unit_id'], '|', (r['sebab'] or '')[:90])


if __name__ == '__main__':
    main()
