#!/usr/bin/env python3
"""Pengawal integriti `bank/unit.csv` selepas setiap pembinaan semula.

    python3 alat/semak_bank.py              # laporan penuh 13 semakan
    python3 alat/semak_bank.py --ringkas    # baris ringkasan sahaja
    python3 alat/semak_bank.py --had-contoh 10

Hanya membaca dan melapor — tidak mengubah mana-mana fail bank atau kerja.
Kod keluar: 0 jika lulus (amaran dibenarkan), 1 jika ada kegagalan, 2 jika
fail input tiada / tidak sah.
"""
import argparse
import csv
import math
import os
import re
import sys
from collections import Counter, defaultdict

ALAT = os.path.dirname(os.path.abspath(__file__))
AKAR = os.environ.get('SEMAK_AKAR', os.path.dirname(ALAT))
if ALAT not in sys.path:
    sys.path.insert(0, ALAT)

import agih  # noqa: E402

# Satu sumber konfigurasi: CLI flag > env var (SEMAK_*) > lalai CFG.
CFG = {
    'bank_csv': os.environ.get('SEMAK_BANK_CSV', f'{AKAR}/bank/unit.csv'),
    'bank_dir': os.environ.get('SEMAK_BANK_DIR', f'{AKAR}/bank'),
    'bab_csv': os.environ.get('SEMAK_BAB_CSV', f'{AKAR}/kerja/bab.csv'),
    'bab_v3_csv': os.environ.get('SEMAK_BAB_V3_CSV', f'{AKAR}/kerja/bab-v3.csv'),
    'v3_csv': os.environ.get('SEMAK_V3_CSV', f'{AKAR}/kerja/v3.csv'),
    'ambang_bercampur': float(os.environ.get('SEMAK_AMBANG_BERCAMPUR', '0.70')),
    'had_contoh': int(os.environ.get('SEMAK_HAD_CONTOH', '5')),
    # agih.BAB membaca kamus-math.yaml (18 bab T4/T5); v3/leksikon menambah T1-T3 (19 kod).
    'kod_tambahan': os.environ.get('SEMAK_KOD_TAMBAHAN', 'T1-T3'),
}

JENIS_SAH = ('objektif', 'subjektif')
JAWAPAN_OBJ_SAH = ('A', 'B', 'C', 'D')
# Lajur `jawapan` membawa label peringkat kertas bila huruf per-soalan tiada
# (ditulis agih.py, ditimpa potong.py bila kunci.csv ada huruf untuk soalan itu).
LABEL_TIADA_HURUF = ('tiada', 'ada_skema', 'cadangan_sahaja')
BERCAMPUR_SAH = ('ya', 'tidak')
INT_RE = re.compile(r'^-?\d+$')


def bina_kod_sah(tambahan_str):
    """Gabungkan kod dari agih.BAB dengan kod tambahan (lalai T1-T3 -> 19 kod)."""
    kod = {k for k, _, _ in agih.BAB}
    for item in (tambahan_str or '').split(','):
        k = item.strip()
        if k:
            kod.add(k)
    return kod


def baca_csv(path):
    """Pulangkan (fieldnames, rows) daripada CSV UTF-8."""
    with open(path, newline='', encoding='utf-8') as f:
        r = csv.DictReader(f)
        return list(r.fieldnames or []), list(r)


def urai_sampingan(teks):
    """Pecahkan medan `bab_sampingan` dipisah ';' -> (senarai_kod, ada_token_kosong)."""
    t = (teks or '').strip()
    if not t:
        return [], False
    bahagian = [b.strip() for b in t.split(';')]
    return [b for b in bahagian if b], any(not b for b in bahagian)


def laluan_imej_sah(rel, bank_dir):
    """Pastikan laluan relatif berada dalam bank_dir dan merujuk fail sebenar."""
    if not rel or os.path.isabs(rel):
        return False
    norm = os.path.normpath(rel)
    if norm == '..' or norm.startswith('..' + os.sep):
        return False
    return os.path.isfile(os.path.join(bank_dir, norm))


def semak_kongsi_bercampur(baris, ambang):
    """Semak [11] bagi satu baris; pulangkan True jika sah, False jika rosak."""
    k_str = (baris.get('kongsi') or '').strip()
    b_str = (baris.get('bercampur') or '').strip()
    if not k_str and not b_str:
        return True  # belum ditag v3
    if not k_str or not b_str:
        return False
    try:
        k = float(k_str)
    except ValueError:
        return False
    if not math.isfinite(k) or not (0.0 <= k <= 1.0):
        return False
    if b_str not in BERCAMPUR_SAH:
        return False
    jangka = 'ya' if k < ambang else 'tidak'
    return b_str == jangka


def pilih_bab_rujukan(bab_csv, bab_v3_csv, bab_override, bab_v3_override):
    """Tentukan senarai (label, path) fail bab untuk silang semak unit_id."""
    calon = []
    if bab_override and not bab_v3_override:
        calon = [(os.path.basename(bab_csv), bab_csv)]
    elif bab_v3_override and not bab_override:
        calon = [(os.path.basename(bab_v3_csv), bab_v3_csv)]
    else:
        if bab_csv:
            calon.append(('bab.csv', bab_csv))
        if bab_v3_csv:
            calon.append(('bab-v3.csv', bab_v3_csv))
    return [(nama, p) for nama, p in calon if p and os.path.exists(p)]


def baca_buang(path):
    """Set unit_id berstatus `buang` dalam v3.csv (bukan soalan sebenar)."""
    if not path or not os.path.exists(path):
        return frozenset()
    with open(path, newline='', encoding='utf-8') as f:
        return frozenset(r['unit_id'] for r in csv.DictReader(f)
                         if (r.get('status') or '') == 'buang')


def tambah_unik(senarai, dilihat, item):
    if item not in dilihat:
        dilihat.add(item)
        senarai.append(item)


def jalankan_semakan(fieldnames, rows, bank_dir, rujukan_bab, kod_sah, ambang,
                     kecuali=frozenset()):
    """Jalankan semua 13 semakan dan pulangkan senarai rekod dapatan.

    `kecuali` = unit yang sengaja tidak masuk bank (status `buang` dalam v3.csv:
    baris arahan, halaman rumus). Unit itu masih ada dalam bab.csv, jadi tanpa
    pengecualian semakan [2b] akan melaporkannya sebagai hilang.
    """
    uid_kira = Counter()
    uid_tertib = []
    uid_set = set()
    by_kertas = defaultdict(list)

    for idx, r in enumerate(rows, start=2):
        uid = (r.get('unit_id') or '').strip()
        uid_label = uid or f'(baris-{idx})'
        uid_kira[uid] += 1
        tambah_unik(uid_tertib, uid_set, uid)
        by_kertas[(r.get('kertas') or '').strip()].append((uid_label, r))

    # [1] unit_id berganda (termasuk kosong)
    s1_dup = [u for u, c in uid_kira.items() if u and c > 1]
    if uid_kira.get('', 0):
        s1_dup.append(f'(kosong x{uid_kira[""]})')

    # [2] silang semak unit_id dengan bab.csv / bab-v3.csv
    semakan_2 = []
    bank_ids_sah = {u for u in uid_set if u}
    for i, (nama_bab, path_bab) in enumerate(rujukan_bab):
        _, brows = baca_csv(path_bab)
        bab_ids = set()
        bab_tertib = []
        for br in brows:
            buid = (br.get('unit_id') or '').strip()
            if buid:
                tambah_unik(bab_tertib, bab_ids, buid)
        tiada_bab = [u for u in uid_tertib if u and u not in bab_ids]
        tiada_bank = [u for u in bab_tertib
                      if u not in bank_ids_sah and u not in kecuali]
        k1 = f'2{chr(97 + i * 2)}'
        k2 = f'2{chr(98 + i * 2)}'
        semakan_2.append((k1, f'unit_id dalam bank tiada dalam {nama_bab}', 'GAGAL', tiada_bab, 'unit'))
        semakan_2.append((k2, f'unit_id dalam {nama_bab} tiada dalam bank', 'GAGAL', tiada_bank, 'unit'))

    s3, s4a, s4b, s5, s6, s7, s8, s9, s9_tiada, s10, s11 = ([] for _ in range(11))
    s4c = []
    s_dilihat = defaultdict(set)

    for idx, r in enumerate(rows, start=2):
        uid = (r.get('unit_id') or '').strip() or f'(baris-{idx})'
        utama = (r.get('bab_utama') or '').strip()
        samp_list, samp_kosong = urai_sampingan(r.get('bab_sampingan'))
        jenis = (r.get('jenis') or '').strip()
        markah_str = (r.get('markah') or '').strip()
        jawapan = (r.get('jawapan') or '').strip()
        imej_str = (r.get('imej') or '').strip()

        # [3] bab_utama kosong tetapi bab_sampingan ada isi
        # (bab_utama ada isi dengan bab_sampingan kosong adalah sah untuk soalan satu bab)
        if not utama and (samp_list or samp_kosong):
            tambah_unik(s3, s_dilihat['3'], uid)

        # [4] bab_utama dan setiap kod bab_sampingan mesti dalam 19 kod sah
        # (kosong = belum ditag, bukan kod salah -> [4c])
        if not utama:
            tambah_unik(s4c, s_dilihat['4c'], uid)
        elif utama not in kod_sah:
            tambah_unik(s4a, s_dilihat['4a'], uid)
        if samp_kosong or any(k not in kod_sah for k in samp_list):
            tambah_unik(s4b, s_dilihat['4b'], uid)

        # [5] bab_utama muncul juga dalam bab_sampingan
        if utama and utama in samp_list:
            tambah_unik(s5, s_dilihat['5'], uid)

        # [6] markah bukan integer, negatif, atau > agih.MARKAH_MAKS
        markah_int = None
        if INT_RE.match(markah_str):
            markah_int = int(markah_str)
            if not (0 <= markah_int <= agih.MARKAH_MAKS):
                tambah_unik(s6, s_dilihat['6'], uid)
        else:
            tambah_unik(s6, s_dilihat['6'], uid)

        # [7] jenis=objektif tetapi markah != 1 (amaran sahaja)
        if jenis == 'objektif' and markah_int != 1:
            tambah_unik(s7, s_dilihat['7'], uid)

        # [8] jenis selain objektif/subjektif
        if jenis not in JENIS_SAH:
            tambah_unik(s8, s_dilihat['8'], uid)

        # [9] jenis=objektif tetapi jawapan bukan A/B/C/D (tiada dikira berasingan)
        if jenis == 'objektif':
            if jawapan in LABEL_TIADA_HURUF:
                tambah_unik(s9_tiada, s_dilihat['9t'], uid)
            elif jawapan not in JAWAPAN_OBJ_SAH:
                tambah_unik(s9, s_dilihat['9'], uid)

        # [10] imej kosong, atau mana-mana laluan imej tiada dalam bank/
        if not imej_str:
            tambah_unik(s10, s_dilihat['10'], uid)
        else:
            bahagian_imej = [p.strip() for p in imej_str.split(';')]
            if any(not laluan_imej_sah(p, bank_dir) for p in bahagian_imej):
                tambah_unik(s10, s_dilihat['10'], uid)

        # [11] kongsi 0..1 & bercampur selaras dengan ambang
        if not semak_kongsi_bercampur(r, ambang):
            tambah_unik(s11, s_dilihat['11'], uid)

    # [12] kertas berganda dengan atribusi berbeza, atau atribusi != kertas
    # [13] kertas yang ada unit tetapi tiada satu pun imej sah
    s12, s13_kertas, s13_contoh = [], [], []
    for kertas, item_list in by_kertas.items():
        atribusi_set = {(r.get('atribusi') or '').strip() for _, r in item_list}
        pelbagai_atribusi = len(atribusi_set) > 1
        ada_imej_kertas = False
        for uid, r in item_list:
            atr = (r.get('atribusi') or '').strip()
            if pelbagai_atribusi or not kertas or not atr or atr != kertas:
                tambah_unik(s12, s_dilihat['12'], uid)
            imej_str = (r.get('imej') or '').strip()
            if imej_str and any(laluan_imej_sah(p.strip(), bank_dir) for p in imej_str.split(';')):
                ada_imej_kertas = True
        if not ada_imej_kertas:
            s13_kertas.append(kertas or '(kosong)')
            s13_contoh.append(item_list[0][0])

    keputusan = [('1', 'unit_id berganda', 'GAGAL', s1_dup, 'unit')]
    keputusan.extend(semakan_2)
    keputusan.extend([
        ('3', 'bab_utama kosong tetapi bab_sampingan ada isi', 'GAGAL', s3, 'unit'),
        ('4a', f'bab_utama bukan dalam {len(kod_sah)} kod sah', 'GAGAL', s4a, 'unit'),
        ('4c', 'bab_utama kosong (belum ditag)', 'INFO', s4c, 'unit'),
        ('4b', f'bab_sampingan ada kod bukan dalam {len(kod_sah)} kod sah', 'GAGAL', s4b, 'unit'),
        ('5', 'bab_utama muncul juga dalam bab_sampingan', 'GAGAL', s5, 'unit'),
        ('6', f'markah bukan integer / negatif / > {agih.MARKAH_MAKS}', 'GAGAL', s6, 'unit'),
        ('7', 'jenis=objektif tetapi markah != 1', 'AMARAN', s7, 'unit'),
        ('8', 'jenis selain objektif/subjektif', 'GAGAL', s8, 'unit'),
        ('9', 'objektif jawapan bukan A/B/C/D/tiada', 'GAGAL', s9, 'unit'),
        ('9b', 'objektif jawapan=tiada', 'INFO', s9_tiada, 'unit'),
        ('10', 'imej kosong atau fail tiada dalam bank/', 'GAGAL', s10, 'unit'),
        ('11', f'kongsi bukan 0..1 atau bercampur tidak selaras (ambang {ambang:.2f})', 'GAGAL', s11, 'unit'),
        ('12', 'kertas dengan atribusi berbeza atau tidak sepadan', 'GAGAL', s12, 'unit'),
        ('13', 'kertas ada unit tetapi tiada satu pun imej', 'GAGAL', s13_contoh, 'kertas', len(s13_kertas)),
    ])

    amaran_skema = []
    if not rujukan_bab:
        amaran_skema.append('kerja/bab.csv dan kerja/bab-v3.csv tiada — silang semak [2] dilangkau')
    if 'kongsi' not in fieldnames or 'bercampur' not in fieldnames:
        amaran_skema.append('lajur kongsi/bercampur tiada dalam header (skema pra-v3)')
    return keputusan, amaran_skema


def format_kiraan(item):
    if len(item) == 6:
        _, _, _, contoh, satuan, kiraan = item
        return kiraan, contoh, satuan
    _, _, _, contoh, satuan = item
    return len(contoh), contoh, satuan


def cetak_laporan(bank_label, rows, keputusan, amaran_skema, ringkas, had_contoh):
    """Cetak ringkasan + perincian (kecuali --ringkas) dan pulangkan kod keluar."""
    bil_kertas = len({(r.get('kertas') or '').strip() for r in rows})
    bil_obj = sum(1 for r in rows if (r.get('jenis') or '').strip() == 'objektif')
    print(f'{bank_label}: {len(rows)} unit, {bil_kertas} kertas, {bil_obj} objektif')

    masalah = [x for x in keputusan if x[2] == 'GAGAL' and format_kiraan(x)[0] > 0]
    amaran = [x for x in keputusan if x[2] == 'AMARAN' and format_kiraan(x)[0] > 0]
    info = [x for x in keputusan if x[2] == 'INFO' and format_kiraan(x)[0] > 0]

    if masalah:
        print(f'GAGAL: {len(masalah)} masalah')
    else:
        print('LULUS: tiada masalah')

    if ringkas:
        catatan = []
        if amaran or amaran_skema:
            catatan.append(f'amaran: {len(amaran) + len(amaran_skema)}')
        for item in info:
            kiraan, _, satuan = format_kiraan(item)
            catatan.append(f'{item[1]}: {kiraan} {satuan}')
        if catatan:
            print('  (' + ', '.join(catatan) + ')')
        return 1 if masalah else 0

    for item in keputusan:
        kod, tajuk, tahap = item[0], item[1], item[2]
        kiraan, contoh, satuan = format_kiraan(item)
        tag = f'[{tahap}] ' if tahap != 'GAGAL' else ''
        print(f'  [{kod}] {tag}{tajuk}: {kiraan} {satuan}')
        if kiraan > 0 and contoh and had_contoh > 0:
            papar = contoh[:had_contoh]
            sambung = ', ...' if kiraan > len(papar) else ''
            print('      ' + ', '.join(papar) + sambung)

    for teks in amaran_skema:
        print(f'  [AMARAN] {teks}')

    return 1 if masalah else 0


def main():
    ap = argparse.ArgumentParser(description='Semak integriti bank/unit.csv (baca sahaja).')
    ap.add_argument('--bank', default=None, help='laluan unit.csv')
    ap.add_argument('--bank-dir', default=None, help='folder akar imej bank')
    ap.add_argument('--bab', default=None, help='laluan bab.csv')
    ap.add_argument('--bab-v3', default=None, help='laluan bab-v3.csv')
    ap.add_argument('--ringkas', action='store_true', help='papar baris ringkasan sahaja')
    ap.add_argument('--had-contoh', type=int, default=CFG['had_contoh'],
                    help='bilangan maksimum contoh unit_id per semakan')
    args = ap.parse_args()

    bank_csv = args.bank if args.bank is not None else CFG['bank_csv']
    bank_dir = args.bank_dir if args.bank_dir is not None else CFG['bank_dir']
    bab_csv = args.bab if args.bab is not None else CFG['bab_csv']
    bab_v3_csv = args.bab_v3 if args.bab_v3 is not None else CFG['bab_v3_csv']

    bab_override = (args.bab is not None) or ('SEMAK_BAB_CSV' in os.environ)
    bab_v3_override = (args.bab_v3 is not None) or ('SEMAK_BAB_V3_CSV' in os.environ)

    if not os.path.exists(bank_csv):
        print(f'RALAT: fail bank tiada: {bank_csv}', file=sys.stderr)
        return 2

    fieldnames, rows = baca_csv(bank_csv)
    kod_sah = bina_kod_sah(CFG['kod_tambahan'])
    rujukan_bab = pilih_bab_rujukan(bab_csv, bab_v3_csv, bab_override, bab_v3_override)
    kecuali = baca_buang(CFG['v3_csv'])

    keputusan, amaran_skema = jalankan_semakan(
        fieldnames, rows, bank_dir, rujukan_bab, kod_sah, CFG['ambang_bercampur'],
        kecuali
    )

    try:
        rel = os.path.relpath(bank_csv, AKAR)
        bank_label = bank_csv if rel.startswith('..') else rel
    except ValueError:
        bank_label = bank_csv

    return cetak_laporan(bank_label, rows, keputusan, amaran_skema,
                         args.ringkas, max(0, args.had_contoh))


if __name__ == '__main__':
    sys.exit(main())
