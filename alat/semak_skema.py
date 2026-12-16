#!/usr/bin/env python3
"""semak_skema.py — untuk setiap kertas tanpa skema, semak laman sumber:
ada fail skema dalam folder yang sama, atau pautan skema pada halaman edukaji?
"""
import csv
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import muat as M

AKAR = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
KERJA = f'{AKAR}/kerja'


def main():
    tiada = [r['kertas'] for r in csv.DictReader(open(f'{KERJA}/jawapan.csv'))
             if r['label'] == 'tiada']
    print(f'{len(tiada)} kertas tiada skema\n')

    found, BASE = M.crawl_spm(20)
    ikut_nama, folder = {}, {}
    for d, pdfs in found:
        for p in pdfs:
            n = os.path.basename(p)
            ikut_nama[n] = (d, p)
        folder[d] = pdfs

    for k in tiada:
        if k in ikut_nama:
            d, p = ikut_nama[k]
            lain = [os.path.basename(x) for x in folder[d] if os.path.basename(x) != k]
            print(f'[SPM] {k}  -> folder {d}')
            print(f'      ada: {lain if lain else "TIADA FAIL LAIN"}')
        else:
            print(f'[?]   {k}  tiada dalam senarai spmpaper')

    # edukaji: nama ber-id (1730-kertas-1.pdf) -> cari halaman kertas
    urls = [u.strip() for u in open('/tmp/opencode/all_urls.txt')
            if 'spm-trial-paper-download/mathematics' in u]
    urls = [u for u in urls if not re.search(r'/(all-all|all-[a-z]+|\d{4}-all)$', u)]
    print(f'\n-- edukaji: imbas {len(urls)} halaman senarai --')
    halaman = set()
    for u in sorted(set(urls)):
        try:
            halaman.update(M.PAPER_RE.findall(M.get(u)[0].decode('utf-8', 'ignore')))
        except Exception as e:
            print('ERR', u, str(e)[:40])
    ikut_id = {u.rsplit('/', 1)[-1]: u for u in halaman}
    print(f'{len(halaman)} halaman kertas di laman\n')
    for k in tiada:
        if k in ikut_nama:
            continue
        pid = k.replace('.pdf', '')
        u = ikut_id.get(pid)
        if not u:
            continue
        try:
            html = M.get(u)[0].decode('utf-8', 'ignore')
        except Exception as e:
            print(f'[EDU] {k} halaman gagal: {str(e)[:40]}')
            continue
        pautan = sorted({x for x in re.findall(r'href="([^"]+)"', html)
                         if re.search(r'skema|jawapan|answer|scheme|pp', x, re.I)})
        print(f'[EDU] {k} -> {u}')
        print(f'      pautan skema: {pautan[:5] if pautan else "TIADA"}')
        blok = re.findall(r'(?is)<a[^>]+href="([^"]+)"[^>]*>(.*?)</a>', html)
        for href, teks in blok:
            if re.search(r'skema|jawapan|answer', href + teks, re.I):
                print(f'      * {href}  [{re.sub(r"<[^>]+>", "", teks).strip()[:40]}]')


if __name__ == '__main__':
    main()
