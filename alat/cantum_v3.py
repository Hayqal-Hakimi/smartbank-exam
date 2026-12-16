"""Cantum tag v3 (markah per bab) ke bab.csv -> bab-v3.csv sedia untuk potong.py.

v3 memberi markah setiap kod bab bagi satu unit, bukan satu label tunggal.
Ikut keputusan 19 kod (14 Dis 2026):

  bab_utama      satu kod sahaja, markah terbanyak; seri -> abjad menaik
  bab_sampingan  kod lain, turun ikut markah, dipisah ';'
  kongsi         markah bab utama / jumlah markah  (0..1)
  bercampur      'ya' bila kongsi < AMBANG_BERCAMPUR (0.70)

Unit tanpa baris v3 (belum ditag / gagal) kekalkan label v2 dan ditanda
`sumber=v2` supaya jelas mana yang belum dipercayai.

Guna:
    python3 alat/cantum_v3.py                     # kerja/bab.csv + kerja/v3.csv
    python3 alat/cantum_v3.py --v3 lain.csv --keluar kerja/bab-v3.csv
"""
import argparse
import csv
import os
import sys

ALAT = os.path.dirname(os.path.abspath(__file__))
AKAR = os.path.dirname(ALAT)
if ALAT not in sys.path:
    sys.path.insert(0, ALAT)

import agih  # noqa: E402

CFG = {
    'bab': os.environ.get('CANTUM_BAB', f'{AKAR}/kerja/bab.csv'),
    'v3': os.environ.get('CANTUM_V3', f'{AKAR}/kerja/v3.csv'),
    'keluar': os.environ.get('CANTUM_KELUAR', f'{AKAR}/kerja/bab-v3.csv'),
    'ambang_bercampur': float(os.environ.get('CANTUM_AMBANG', '0.70')),
}

LAJUR_TAMBAH = ['kongsi', 'bercampur', 'sumber']


def muat_v3(path):
    """unit_id -> (kod_utama, kod_sampingan, kongsi, status); juga set unit `buang`."""
    peta = {}
    buang = set()
    if not os.path.exists(path):
        agih.log(f'v3 tiada: {path}')
        return peta, buang
    with open(path, newline='', encoding='utf-8') as f:
        for r in csv.DictReader(f):
            uid = (r.get('unit_id') or '').strip()
            if not uid or r.get('status') == 'gagal':
                continue
            if r.get('status') == 'buang':
                buang.add(uid)
                continue
            markah = urai_markah(r.get('kod_markah'))
            if not markah:
                continue
            # turun ikut markah, seri ikut abjad -> utama sentiasa satu kod
            susun = sorted(markah, key=lambda x: (-x[1], x[0]))
            utama = susun[0][0]
            sampingan = ';'.join(k for k, _ in susun[1:])
            jum = sum(m for _, m in susun)
            kongsi = round(susun[0][1] / jum, 4) if jum else 0.0
            peta[uid] = (utama, sampingan, kongsi, r.get('status') or 'ok')
    return peta, buang


def urai_markah(teks):
    """'[["T4-B8",8],["T4-B4",5]]' -> [('T4-B8', 8), ('T4-B4', 5)]."""
    if not teks:
        return []
    import json
    try:
        data = json.loads(teks)
    except (ValueError, TypeError):
        return []
    hasil = []
    for item in data if isinstance(data, list) else []:
        if isinstance(item, (list, tuple)) and len(item) == 2:
            try:
                hasil.append((str(item[0]).strip().upper(), int(float(item[1]))))
            except (ValueError, TypeError):
                continue
    return hasil


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--bab', default=CFG['bab'])
    ap.add_argument('--v3', default=CFG['v3'])
    ap.add_argument('--keluar', default=CFG['keluar'])
    ap.add_argument('--ambang', type=float, default=CFG['ambang_bercampur'])
    args = ap.parse_args()

    if not os.path.exists(args.bab):
        agih.log(f'bab.csv tiada: {args.bab} — jalankan "agih.py bab" dahulu')
        return 1

    peta, buang = muat_v3(args.v3)
    with open(args.bab, newline='', encoding='utf-8') as f:
        rows = list(csv.DictReader(f))

    lajur = list(rows[0].keys()) if rows else []
    for k in LAJUR_TAMBAH:
        if k not in lajur:
            lajur.append(k)

    kira = {'v3': 0, 'v2': 0, 'bercampur': 0, 'seri': 0, 'buang': 0}
    keluar = []
    for r in rows:
        if r['unit_id'] in buang:
            kira['buang'] += 1
            continue
        keluar.append(r)
        tag = peta.get(r['unit_id'])
        if tag:
            utama, sampingan, kongsi, status = tag
            r['bab_utama'] = utama
            r['bab_sampingan'] = sampingan
            r['kongsi'] = f'{kongsi:.4f}'
            r['bercampur'] = 'ya' if kongsi < args.ambang else 'tidak'
            r['status'] = status if status == 'seri' or status.startswith('semakan:') else 'v3'
            r['sumber'] = 'v3'
            kira['v3'] += 1
            kira['bercampur'] += r['bercampur'] == 'ya'
            kira['seri'] += status == 'seri'
        else:
            r['kongsi'] = ''
            r['bercampur'] = ''
            r['sumber'] = 'v2'
            kira['v2'] += 1

    os.makedirs(os.path.dirname(args.keluar) or '.', exist_ok=True)
    with open(args.keluar, 'w', newline='', encoding='utf-8') as f:
        w = csv.DictWriter(f, fieldnames=lajur)
        w.writeheader()
        w.writerows(keluar)

    agih.log(f'cantum: {kira["v3"]} unit v3, {kira["v2"]} kekal v2, '
             f'bercampur {kira["bercampur"]} (ambang {args.ambang}), seri {kira["seri"]}, '
             f'buang {kira["buang"]} -> {args.keluar}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
