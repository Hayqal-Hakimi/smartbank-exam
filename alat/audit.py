"""Pilih unit untuk semakan mata — kerja/semak-mata.csv.

Prinsip: bukan 40 rawak. Setiap unit dipilih kerana ia **paling memberi maklumat**
jika disemak:

1. Tag bercanggah — leksikon kata kunci lawan model (kerja/audit.csv, kategori
   `beza_3`, `model_sahaja`, `kedua_kosong`). Salah satu pihak silap; semakan mata
   terus menunjukkan siapa.
2. Huruf jawapan berisiko — kertas itu skemanya separa/gagal dibaca.
3. Sempadan 0.70–0.85 — bab dominan tidak jelas, paling mudah tersalah tag.
4. Liputan — setiap kod bab dan kedua-dua jenis soalan mesti ada wakil, supaya
   40 semakan menguji 19 cabang, bukan 40 soalan dari bab yang sama.

Guna:
    python3 alat/audit.py                    # 40 unit, tulis kerja/semak-mata.csv
    python3 alat/audit.py --n 20
    python3 alat/audit.py --semua            # satu unit setiap kertas (audit penuh)
"""
import argparse
import csv
import os

ALAT = os.path.dirname(os.path.abspath(__file__))
AKAR = os.path.dirname(ALAT)

CFG = {
    'bank': os.environ.get('AUDIT_BANK', f'{AKAR}/bank/unit-guna.csv'),
    'audit_csv': os.environ.get('AUDIT_AUDIT_CSV', f'{AKAR}/kerja/audit.csv'),
    'kunci_status': os.environ.get('AUDIT_KUNCI_STATUS', f'{AKAR}/kerja/kunci-status.csv'),
    'keluar': os.environ.get('AUDIT_KELUAR', f'{AKAR}/kerja/semak-mata.csv'),
    'n': int(os.environ.get('AUDIT_N', '40')),
    'benih': int(os.environ.get('AUDIT_BENIH', '1449')),
    'kongsi_ragu': (0.70, 0.85),
    'lajur': ['unit_id', 'kertas', 'jenis', 'bab_utama', 'bab_sampingan', 'markah',
              'jawapan', 'keyakinan', 'skor', 'sebab', 'imej',
              'keputusan', 'bab_betul', 'nota'],
}

BOBOT = {
    'beza_3': 5,          # model dan leksikon pilih bab berbeza
    'model_sahaja': 3,    # model sahaja, tiada sokongan kata kunci
    'kedua_kosong': 3,    # tiada bukti langsung
    'huruf-risiko': 3,    # skema kertas separa/gagal → huruf mungkin salah
    'kongsi_ragu': 2,     # bab dominan tidak jelas
    'tiada-jawapan': 2,
    'sempadan-t13': 1,    # T1-T3 paling mudah tertukar dengan T4
    'status-semakan': 1,
}


def baca(p, kunci='unit_id'):
    if not os.path.exists(p):
        return {}
    return {r[kunci]: r for r in csv.DictReader(open(p, encoding='utf-8'))}


def skor_unit(r, audit, kunci):
    """Pulangkan (skor, senarai sebab)."""
    s, sebab = 0, []

    kat = (audit.get(r['unit_id']) or {}).get('kategori', '')
    if kat == 'beza_3':
        s += BOBOT['beza_3']
        sebab.append(f'tag-bercanggah({audit[r["unit_id"]].get("lex_kod","")} vs '
                     f'{audit[r["unit_id"]].get("model_kod","")})')
    elif kat == 'model_sahaja':
        s += BOBOT['model_sahaja']
        sebab.append('model-sahaja')
    elif kat == 'kedua_kosong':
        s += BOBOT['kedua_kosong']
        sebab.append('tiada-bukti-tag')

    st = (kunci.get(r['kertas']) or {}).get('status', '')
    if st and st != 'penuh':
        s += BOBOT['huruf-risiko']
        sebab.append(f'skema-{st}')

    try:
        k = float(r.get('kongsi') or 1)
        lo, hi = CFG['kongsi_ragu']
        if lo <= k <= hi:
            s += BOBOT['kongsi_ragu']
            sebab.append(f'kongsi-{k:.2f}')
    except ValueError:
        pass

    if r.get('jawapan') == 'tiada':
        s += BOBOT['tiada-jawapan']
        sebab.append('tiada-jawapan')
    if (r.get('bab_utama') or '').startswith('T1-T3'):
        s += BOBOT['sempadan-t13']
        sebab.append('sempadan-t13')
    if (r.get('status') or '').startswith('semakan'):
        s += BOBOT['status-semakan']
        sebab.append(r['status'])
    return s, sebab


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--bank', default=CFG['bank'])
    ap.add_argument('--keluar', default=CFG['keluar'])
    ap.add_argument('--n', type=int, default=CFG['n'])
    ap.add_argument('--semua', action='store_true', help='satu unit setiap kertas')
    a = ap.parse_args()

    bank = list(csv.DictReader(open(a.bank, encoding='utf-8')))
    audit = baca(CFG['audit_csv'])
    kunci = baca(CFG['kunci_status'], 'kertas')

    calon = []
    for r in bank:
        s, sebab = skor_unit(r, audit, kunci)
        imej = r.get('imej') or ''
        calon.append((s, sebab, r, imej))
    calon.sort(key=lambda x: (-x[0], x[2]['kertas'], x[2]['unit_id']))

    if a.semua:
        pilih, dilihat_kertas = [], set()
        for s, sebab, r, imej in calon:
            if r['kertas'] in dilihat_kertas:
                continue
            dilihat_kertas.add(r['kertas'])
            pilih.append((s, sebab, r, imej))
    else:
        pilih, kertas, kod, jenis = [], set(), set(), set()
        for s, sebab, r, imej in calon:
            if len(pilih) >= a.n:
                break
            if r['kertas'] in kertas:
                continue
            kertas.add(r['kertas'])
            kod.add(r['bab_utama'])
            jenis.add(r['jenis'])
            pilih.append((s, sebab, r, imej))
        # Liputan: pastikan setiap kod bab ada wakil. Buang unit paling lemah
        # daripada bab yang ada lebih daripada satu wakil, ganti dengan wakil
        # terbaik bab yang belum ada.
        hitung = {}
        for _, _, r, _ in pilih:
            hitung[r['bab_utama']] = hitung.get(r['bab_utama'], 0) + 1
        for perlu in sorted({r['bab_utama'] for r in bank} - kod):
            ganti = next((c for c in calon
                          if c[2]['bab_utama'] == perlu
                          and c[2]['kertas'] not in kertas), None)
            if not ganti:
                continue
            for i in range(len(pilih) - 1, -1, -1):
                r = pilih[i][2]
                if hitung.get(r['bab_utama'], 0) > 1:
                    hitung[r['bab_utama']] -= 1
                    kertas.discard(r['kertas'])
                    kertas.add(ganti[2]['kertas'])
                    hitung[perlu] = hitung.get(perlu, 0) + 1
                    kod.add(perlu)
                    pilih[i] = ganti
                    break

    with open(a.keluar, 'w', newline='', encoding='utf-8') as f:
        w = csv.DictWriter(f, fieldnames=CFG['lajur'], extrasaction='ignore')
        w.writeheader()
        for s, sebab, r, imej in pilih:
            w.writerow({**{k: r.get(k, '') for k in CFG['lajur']},
                        'skor': s, 'sebab': '|'.join(sebab), 'imej': imej,
                        'keputusan': '', 'bab_betul': '', 'nota': ''})

    print(f'{a.keluar}: {len(pilih)} unit')
    for s, sebab, r, imej in pilih:
        print(f'  {s:2d}  {r["unit_id"][:34]:34s} {r["bab_utama"]:7s} {",".join(sebab)[:60]}')


if __name__ == '__main__':
    main()
