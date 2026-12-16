#!/usr/bin/env python3
"""Audit konsensus v3: bandingkan leksikon `petunjuk-math.yaml` vs model `kerja/v3.csv`.

    python3 alat/audit_v3.py                  # jana kerja/audit.csv
    python3 alat/audit_v3.py --ringkas        # + jadual kiraan, 10 kekeliruan, desil kongsi
    python3 alat/audit_v3.py --sampel 40      # + kerja/audit-sampel.csv & kerja/audit-kunci.csv
"""
import argparse
import csv
import os
import random
import re
import sys
from collections import Counter

import yaml

ALAT = os.path.dirname(os.path.abspath(__file__))
AKAR = os.path.dirname(ALAT)
if ALAT not in sys.path:
    sys.path.insert(0, ALAT)

import semak_petunjuk as SP
import tag_v3 as V3

# Satu sumber konfigurasi: CLI flag > env var (AUDITV3_*) > lalai CFG.
CFG = {
    'v3_csv': os.environ.get('AUDITV3_V3_CSV', f'{AKAR}/kerja/v3.csv'),
    'bab_csv': os.environ.get('AUDITV3_BAB_CSV', f'{AKAR}/kerja/bab.csv'),
    'petunjuk': os.environ.get('AUDITV3_PETUNJUK', f'{AKAR}/alat/petunjuk-math.yaml'),
    'audit_csv': os.environ.get('AUDITV3_AUDIT_CSV', f'{AKAR}/kerja/audit.csv'),
    'sampel_csv': os.environ.get('AUDITV3_SAMPEL_CSV', f'{AKAR}/kerja/audit-sampel.csv'),
    'kunci_csv': os.environ.get('AUDITV3_KUNCI_CSV', f'{AKAR}/kerja/audit-kunci.csv'),
    'benih': int(os.environ.get('AUDITV3_BENIH', '1449')),
    'julat_kongsi': (0.70, 0.85),
    'teks_pendek': int(os.environ.get('AUDITV3_TEKS_PENDEK', '140')),
    'top_keliru': int(os.environ.get('AUDITV3_TOP_KELIRU', '10')),
}

AUDIT_LAJUR = [
    'unit_id', 'kertas', 'jenis', 'markah', 'bab_status',
    'lex_kod', 'lex_skor', 'model_kod', 'kongsi', 'model_status', 'kategori',
]


def keputusan_leksikon(teks, data_petunjuk):
    sc = SP.kira_skor(teks.lower(), data_petunjuk)
    if not sc:
        return '', 0, 'tiada'
    susun = sorted(sc.items(), key=lambda x: (-x[1], x[0]))
    maks = susun[0][1]
    tertinggi = [k for k, v in susun if v == maks]
    if len(tertinggi) > 1:
        return ';'.join(tertinggi), maks, 'seri'
    return tertinggi[0], maks, 'jelas'


def kelaskan(lex_keadaan, lex_kod, mod_status, mod_kod):
    """Kelaskan kepada 5 kategori: setuju, leksikon_sahaja, model_sahaja, kedua_kosong, beza_3.

    shortcut: kes `model_status == 'seri'` dikira tidak tunggal (`beza_3` bila
    leksikon jelas, atau `model_sahaja` bila leksikon tiada/seri dan model ada calon).
    """
    lex_jelas = lex_keadaan == 'jelas'
    mod_ada = mod_status in ('ok', 'seri') and bool(mod_kod)
    mod_jelas = mod_status == 'ok' and bool(mod_kod)

    if lex_jelas and mod_jelas and lex_kod == mod_kod:
        return 'setuju'
    if lex_jelas and not mod_ada:
        return 'leksikon_sahaja'
    if not lex_jelas and mod_ada:
        return 'model_sahaja'
    if not lex_jelas and not mod_ada:
        return 'kedua_kosong'
    return 'beza_3'


def bina_audit(v3_rows, bab_map, teks_peta, data_petunjuk):
    hasil = []
    for v in v3_rows:
        uid = v['unit_id']
        b = bab_map.get(uid, {})
        txt = teks_peta.get(uid, '')
        lex_kod, lex_skor, lex_keadaan = keputusan_leksikon(txt, data_petunjuk)
        mod_kod = v.get('kod_utama', '')
        mod_status = v.get('status', 'gagal')
        kat = kelaskan(lex_keadaan, lex_kod, mod_status, mod_kod)
        hasil.append({
            'unit_id': uid,
            'kertas': b.get('kertas', ''),
            'jenis': b.get('jenis', ''),
            'markah': b.get('markah', ''),
            'bab_status': b.get('status', ''),
            'lex_kod': lex_kod,
            'lex_skor': lex_skor,
            'model_kod': mod_kod,
            'kongsi': v.get('kongsi', '0.0'),
            'model_status': mod_status,
            'kategori': kat,
            '_teks': re.sub(r'\s+', ' ', txt).strip()[:CFG['teks_pendek']],
        })
    return hasil


def cetak_ringkas(audit_rows):
    kat = Counter(r['kategori'] for r in audit_rows)
    st = Counter(r['model_status'] for r in audit_rows)
    print(f'jumlah={len(audit_rows)} | status: ok={st["ok"]} seri={st["seri"]} gagal={st["gagal"]}')
    for k in ('setuju', 'model_sahaja', 'leksikon_sahaja', 'beza_3', 'kedua_kosong'):
        print(f'  {k:<16s}: {kat[k]}')

    keliru = Counter()
    for r in audit_rows:
        if r['kategori'] == 'beza_3':
            keliru[f'{r["lex_kod"]}->{r["model_kod"]}'] += 1
    print(f'kekeliruan_teratas ({CFG["top_keliru"]}):')
    if not keliru:
        print('  tiada')
    else:
        for pasang, bil in keliru.most_common(CFG['top_keliru']):
            print(f'  {pasang}: {bil}')

    desil = [0] * 10
    for r in audit_rows:
        if r['model_status'] == 'gagal':
            continue
        try:
            kval = float(r['kongsi'] or 0.0)
        except ValueError:
            continue
        idx = min(9, max(0, int(kval * 10)))
        desil[idx] += 1
    print('desil_kongsi:')
    for i, bil in enumerate(desil):
        bawah, atas = i / 10, (i + 1) / 10
        print(f'  {bawah:.1f}-{atas:.1f}: {bil}')


def pilih_sampel(audit_rows, n, benih):
    """Sampel berstrata rawak berbenih: maks 1 unit/kertas; wajib tong kongsi 0.70-0.85 & unit buta."""
    rng = random.Random(benih)
    lo, hi = CFG['julat_kongsi']

    def boleh_kongsi(r):
        if r['model_status'] == 'gagal':
            return False
        try:
            k = float(r['kongsi'] or 0.0)
        except ValueError:
            return False
        return lo <= k <= hi

    def adalah_buta(r):
        return r['bab_status'] == 'semakan:tiada-kata-kunci' or r['lex_kod'] == ''

    kumpulan_kongsi = [r for r in audit_rows if boleh_kongsi(r)]
    kumpulan_buta = [r for r in audit_rows if adalah_buta(r)]
    kumpulan_beza = [r for r in audit_rows if r['kategori'] == 'beza_3']
    kumpulan_semua = list(audit_rows)

    dipilih, guna_uid, guna_kertas = [], set(), set()

    def tarik(kolam, kuota):
        salin = list(kolam)
        rng.shuffle(salin)
        dapat = 0
        for r in salin:
            if dapat >= kuota or len(dipilih) >= n:
                break
            if r['unit_id'] in guna_uid or r['kertas'] in guna_kertas:
                continue
            guna_uid.add(r['unit_id'])
            guna_kertas.add(r['kertas'])
            dipilih.append(r)
            dapat += 1

    # Wajib pastikan kedua-dua tong kritikal terwakili sekurang-kurangnya ~25% setiap satu (min 1).
    kuota_wajib = max(1, n // 4)
    tarik(kumpulan_kongsi, kuota_wajib)
    tarik(kumpulan_buta, kuota_wajib)
    tarik(kumpulan_beza, kuota_wajib)
    tarik(kumpulan_semua, n - len(dipilih))
    return dipilih


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--ringkas', action='store_true')
    ap.add_argument('--sampel', type=int, default=0)
    ap.add_argument('--benih', type=int, default=CFG['benih'])
    args = ap.parse_args()

    if not os.path.exists(CFG['v3_csv']):
        sys.exit(f'tiada {CFG["v3_csv"]} — jalankan alat/tag_v3.py dahulu')

    v3_rows = list(csv.DictReader(open(CFG['v3_csv'], newline='', encoding='utf-8')))
    bab_rows = list(csv.DictReader(open(CFG['bab_csv'], newline='', encoding='utf-8')))
    bab_map = {r['unit_id']: r for r in bab_rows}
    sasaran_bab = [bab_map[v['unit_id']] for v in v3_rows if v['unit_id'] in bab_map]

    data_petunjuk = yaml.safe_load(open(CFG['petunjuk'], encoding='utf-8')) or {}
    teks_peta, _ = V3.bina_indeks_teks(sasaran_bab)
    audit_rows = bina_audit(v3_rows, bab_map, teks_peta, data_petunjuk)

    with open(CFG['audit_csv'], 'w', newline='', encoding='utf-8') as f:
        w = csv.DictWriter(f, fieldnames=AUDIT_LAJUR, extrasaction='ignore')
        w.writeheader()
        w.writerows(audit_rows)

    if args.ringkas:
        cetak_ringkas(audit_rows)

    if args.sampel > 0:
        sampel = pilih_sampel(audit_rows, args.sampel, args.benih)
        with open(CFG['sampel_csv'], 'w', newline='', encoding='utf-8') as f:
            w = csv.DictWriter(f, fieldnames=AUDIT_LAJUR, extrasaction='ignore')
            w.writeheader()
            w.writerows(sampel)
        with open(CFG['kunci_csv'], 'w', newline='', encoding='utf-8') as f:
            w = csv.writer(f)
            w.writerow(['unit_id', 'teks_pendek', '', ''])
            for r in sampel:
                w.writerow([r['unit_id'], r['_teks'], '', ''])
        print(f'sampel={len(sampel)} -> {CFG["sampel_csv"]} + {CFG["kunci_csv"]}')


if __name__ == '__main__':
    main()
