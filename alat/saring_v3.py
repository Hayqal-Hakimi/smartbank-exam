#!/usr/bin/env python3
"""Saring unit sebelum larian kedua `tag_v3.py`: buang cache unit yang teksnya palsu.

Kenapa perlu: ~5% unit dalam bank ialah baris **arahan/kulit kertas** yang tersalah
dipotong jadi "soalan" (`agih.cari_permulaan()`), dan ~210 unit lagi teks OCR-nya
kosong walaupun halaman itu ada teks. Cache `kerja/v3/` menyimpan status `buta` /
tag lama, jadi larian semula akan melangkaunya.

Apa dibuat:
  1. Kira semula teks setiap unit dengan `tag_v3.bina_indeks_teks()`.
  2. Unit yang teksnya baris arahan / halaman arahan -> tulis status `buang`.
  3. Unit `buta`/tag lama yang teks baharunya kini boleh dipakai -> padam cache
     supaya larian seterusnya menandanya semula.

Guna:
    python3 alat/saring_v3.py            # lapor sahaja (tiada fail disentuh)
    python3 alat/saring_v3.py --buat     # tulis/padam cache
"""
import argparse
import csv
import json
import os
import sys

ALAT = os.path.dirname(os.path.abspath(__file__))
AKAR = os.path.dirname(ALAT)
if ALAT not in sys.path:
    sys.path.insert(0, ALAT)

import agih        # noqa: E402
import tag_v3 as V  # noqa: E402


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--buat', action='store_true', help='tulis/padam cache (lalai: lapor sahaja)')
    args = ap.parse_args()

    rows = V.muat_bab_csv(V.CFG['bab_csv'])
    teks, sumber = V.bina_indeks_teks(rows)
    kira = {'buang': 0, 'padam_buta': 0, 'padam_halaman': 0, 'kekal': 0, 'kosong': 0}

    for r in rows:
        uid = r['unit_id']
        t = teks.get(uid, '') or ''
        s = sumber.get(uid, '')
        fail = V.laluan_cache(uid)
        ada = os.path.exists(fail)
        palsu = (s == 'arahan'
                 or any(m in t[:300].lower() for m in V.PENANDA_SOALAN_PALSU))
        if palsu:
            kira['buang'] += 1
            if args.buat:
                rekod = {
                    'unit_id': uid, 'kod_markah': [], 'kod_utama': '', 'kongsi': 0.0,
                    'model': '', 'cubaan': 0, 'pembaikan': False, 'status': 'buang',
                    'kos_teks': {'panggilan': 0, 'input': 0, 'output': 0, 'reasoning': 0,
                                 'cache_read': 0, 'cost': 0.0},
                    'calon_leksikon': [], 'ralat': 'baris-arahan',
                }
                os.makedirs(os.path.dirname(fail), exist_ok=True)
                with open(fail, 'w', encoding='utf-8') as f:
                    json.dump(rekod, f, ensure_ascii=False, indent=1)
            continue
        if not t.strip():
            kira['kosong'] += 1
            continue
        if ada:
            try:
                lama = json.load(open(fail, encoding='utf-8'))
            except Exception:
                lama = {}
            min_aksara = 25 if r.get('jenis') == 'objektif' else V.CFG['min_aksara_model']
            if s == 'halaman':
                # Teks blok soalan gagal dipotong: tag lama (jika ada) dibina atas teks
                # pendek/halaman lain — tandakan semula guna teks halaman.
                kira['padam_halaman'] += 1
                if args.buat:
                    os.remove(fail)
                continue
            if lama.get('status') == 'buta' and len(t.strip()) >= min_aksara:
                kira['padam_buta'] += 1
                if args.buat:
                    os.remove(fail)
                continue
        kira['kekal'] += 1

    agih.log(f'saring: {kira} ({"DITULIS" if args.buat else "lapor sahaja"})')
    return 0


if __name__ == '__main__':
    sys.exit(main())
