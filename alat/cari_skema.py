#!/usr/bin/env python3
"""cari_skema.py — senarai & muat turun skema yang belum ada dalam korpus.

    python3 cari_skema.py            # senarai sahaja
    python3 cari_skema.py --muat 6   # muat turun (6 pekerja selari)

Sumber sama dengan muat.py: edukaji.my (melalui halaman kertas) dan
trial.spmpaper.me (senarai direktori). Dedup ikut nama fail + sha256.
"""
import argparse
import hashlib
import os
import re
import sys
import urllib.parse
from concurrent.futures import ThreadPoolExecutor

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import muat as M

ROOT = M.ROOT
DAFTAR = '/tmp/opencode/all_urls.txt'


def nama_skema_ada():
    nama = set()
    for src in ('edu', 'spmpaper'):
        d = f'{ROOT}/{src}/skema'
        if os.path.isdir(d):
            nama.update(f for f in os.listdir(d) if f.endswith('.pdf'))
    return nama


def senarai_edukaji(minit):
    urls = [u.strip() for u in open(DAFTAR) if 'spm-trial-paper-download/mathematics' in u]
    urls = [u for u in urls if not re.search(r'/(all-all|all-[a-z]+|\d{4}-all)$', u)]
    soalan, skema = M.senarai_edu(sorted(set(urls)), minit)
    return skema


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--muat', type=int, default=0, help='bilangan pekerja muat turun (0 = senarai sahaja)')
    ap.add_argument('--minit', type=int, default=40)
    args = ap.parse_args()

    ada = nama_skema_ada()
    for src in ('edu', 'spmpaper'):
        for sub in ('soalan', 'skema'):
            d = f'{ROOT}/{src}/{sub}'
            for f in sorted(os.listdir(d)) if os.path.isdir(d) else []:
                if f.endswith('.pdf'):
                    M.SEEN.setdefault(hashlib.sha256(open(f'{d}/{f}', 'rb').read()).hexdigest(),
                                      f'{src}/{sub}/{f}')
    print(f'skema dalam korpus: {len(ada)}')

    baru = []
    for u in senarai_edukaji(args.minit):
        nama = u.rsplit('/', 1)[-1] + '.pdf'
        if nama not in ada:
            baru.append(('edu', nama, u))
    print(f'edukaji: {len(baru)} skema belum ada')

    found, BASE = M.crawl_spm(args.minit)
    spm = 0
    for d, pdfs in found:
        for p in pdfs:
            nama = os.path.basename(p)
            low = nama.lower()
            if 'skema' not in low and 'answer' not in low:
                continue
            if nama in ada:
                continue
            baru.append(('spmpaper', nama, BASE + urllib.parse.quote(p.lstrip('/'), safe='/()')))
            spm += 1
    print(f'spmpaper: {spm} skema belum ada')
    print(f'jumlah calon baharu: {len(baru)}')
    for src, nama, _ in baru[:60]:
        print(f'  {src}  {nama}')

    if not args.muat or not baru:
        return

    def kerja(item):
        src, nama, url = item
        try:
            if src == 'edu':
                data, ralat = M.edu_fetch(url)
                if ralat:
                    print(f'  GAGAL {nama} ({ralat})')
                    return None
            else:
                for cubaan in range(1, M.RETRY + 1):
                    try:
                        data = M.get(url)[0]
                        break
                    except Exception as e:
                        data = None
                        if cubaan == M.RETRY:
                            print(f'  GAGAL {nama} {str(e)[:40]}')
                            return None
                        import time
                        time.sleep(3 * cubaan)
            if not data or not data.startswith(b'%PDF'):
                print(f'  BUKAN-PDF {nama}')
                return None
            h = hashlib.sha256(data).hexdigest()
            with M.KUNCI:
                if h in M.SEEN:
                    print(f'  lekap {nama} (= {M.SEEN[h]})')
                    return None
                os.makedirs(f'{ROOT}/{src}/skema', exist_ok=True)
                with open(f'{ROOT}/{src}/skema/{nama}', 'wb') as f:
                    f.write(data)
                M.SEEN[h] = f'{src}/skema/{nama}'
            print(f'  OK {src}/skema/{nama} {len(data) / 1048576:.2f} MB')
            return nama
        except Exception as e:
            print(f'  RALAT {nama} {type(e).__name__}:{str(e)[:40]}')
            return None

    with ThreadPoolExecutor(max_workers=max(1, args.muat)) as ex:
        dapat = [r for r in ex.map(kerja, baru) if r]
    print(f'selesai: +{len(dapat)} skema baharu')


if __name__ == '__main__':
    main()
