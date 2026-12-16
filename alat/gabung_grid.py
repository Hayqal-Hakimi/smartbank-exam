"""Gabung huruf grid yang DISAHKAN ke kerja/kunci.csv.

Sumber: kerja/grid-banding.csv (kertas, kaedah, lama, grid, sama, saksi).
Hanya baris `grid == 40` diterima — grid yang tidak lulus gerbang saksi/dua
skala sudah ditolak semasa banding, jadi tiada huruf tekaan masuk.

Huruf grid diutamakan bagi nombor yang belum ada dalam kunci.csv; huruf lama
yang sudah ada tidak ditimpa melainkan `--timpa` diberi.

Guna:
    python3 alat/gabung_grid.py             # lapor sahaja
    python3 alat/gabung_grid.py --buat      # tulis kunci.csv + kunci-status.csv
"""
import argparse
import csv
import os
import sys

ALAT = os.path.dirname(os.path.abspath(__file__))
AKAR = os.path.dirname(ALAT)
sys.path.insert(0, ALAT)

import kunci as K  # noqa: E402
import pasang as P  # noqa: E402

CFG = {
    'banding': os.environ.get('GRID_BANDING', f'{AKAR}/kerja/grid-banding.csv'),
    'kunci': os.environ.get('GRID_KUNCI', f'{AKAR}/kerja/kunci.csv'),
    'status': os.environ.get('GRID_STATUS', f'{AKAR}/kerja/kunci-status.csv'),
    'lajur_kunci': ['kertas', 'soalan', 'huruf', 'kaedah', 'yakin', 'skema'],
}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--buat', action='store_true')
    ap.add_argument('--timpa', action='store_true', help='ganti huruf lama dengan grid')
    a = ap.parse_args()

    if not os.path.exists(CFG['banding']):
        print(f'{CFG["banding"]} tiada — jalankan banding grid dahulu')
        return
    baris = list(csv.DictReader(open(CFG['banding'], encoding='utf-8')))
    calon = [r for r in baris if str(r.get('grid', '')).strip() == '40']

    peta = {f: s for s, f in P.senarai('skema')}
    st = {r['kertas']: r for r in csv.DictReader(open(CFG['status'], encoding='utf-8'))}
    lama = list(csv.DictReader(open(CFG['kunci'], encoding='utf-8')))
    ada = {(r['kertas'], int(r['soalan'])) for r in lama}

    tambah, kena_timpa = [], []
    for r in calon:
        kertas = r['kertas']
        s = st.get(kertas)
        if not s:
            continue
        skema = s.get('skema', '')
        if skema not in peta:
            continue
        hal = int(s.get('halaman') or 1)
        pdf = f'{K.P.CORPUS}/{peta[skema]}/skema/{skema}'
        grid, kaedah, saksi, setuju = K._grid_halaman(pdf, hal, kertas)
        if len(grid) != 40:
            print(f'  tolak {kertas[:34]:34s} grid {len(grid)} (semasa banding 40)')
            continue
        n = 0
        for no, huruf in sorted(grid.items()):
            if (kertas, no) in ada:
                if a.timpa:
                    for x in lama:
                        if x['kertas'] == kertas and int(x['soalan']) == no:
                            x['huruf'] = huruf
                            x['kaedah'] = 'grid'
                            x['yakin'] = str(round(setuju / max(saksi, 1), 2))
                            n += 1
                            kena_timpa.append(kertas)
                continue
            tambah.append({'kertas': kertas, 'soalan': no, 'huruf': huruf,
                           'kaedah': 'grid', 'yakin': str(round(setuju / max(saksi, 1), 2)),
                           'skema': skema})
            n += 1
        print(f'  {kertas[:34]:34s} grid=40 saksi={saksi} setuju={setuju} +{n} huruf')

    lama_n = sum(1 for r in lama)
    print(f'\nkunci.csv: {lama_n} huruf lama, +{len(tambah)} baharu, '
          f'{len(set(kena_timpa))} kertas ditimpa')
    if not a.buat:
        print('(lapor sahaja — guna --buat untuk tulis)')
        return

    semua = [{k: r.get(k, '') for k in CFG['lajur_kunci']} for r in lama] + tambah
    semua.sort(key=lambda r: (r['kertas'], int(r['soalan'])))
    with open(CFG['kunci'], 'w', newline='', encoding='utf-8') as f:
        w = csv.DictWriter(f, fieldnames=CFG['lajur_kunci'])
        w.writeheader()
        w.writerows(semua)
    print(f'kunci.csv ditulis: {len(semua)} huruf')
    print('jalankan semula potong.py supaya huruf masuk bank/unit.csv')


if __name__ == '__main__':
    main()
