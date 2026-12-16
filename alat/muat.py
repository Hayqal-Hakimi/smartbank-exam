#!/usr/bin/env python3
"""muat.py — tambah kertas ke korpus (edukaji + trial.spmpaper.me), selari.

    python3 muat.py --soalan 210 --skema 150 --pekerja 6

Sifat:
  - dedup ikut sha256 bait (nama fail berbeza, isi sama dilangkau)
  - fail yang sudah ada tidak dimuat turun semula (resume)
  - setiap fail: 3 cubaan, jeda 0.5 s; pekerja selari 6 (lalai)
  - manifest ditulis semula; ringkasan.json dikemas kini
"""
import argparse
import csv
import hashlib
import json
import os
import re
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

AKAR = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
ROOT = f'{AKAR}/corpus'
UA = {'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120 Safari/537.36'}
RETRY = 3
RATE = 0.5
PAPER_RE = re.compile(
    r'https://edukaji\.my/spm-trial-paper/\d{4}/mathematics/[a-z0-9-]+/'
    r'[a-z0-9-]+/set-\d+/\d+-[a-z0-9-]+')

KUNCI = threading.Lock()
SEEN = {}


def log(*a):
    print(time.strftime('%H:%M:%S'), *a, flush=True)


def get(url, data=None, headers=None, redirect=True, timeout=90):
    h = dict(UA)
    if headers:
        h.update(headers)
    req = urllib.request.Request(url, headers=h, data=data)
    if redirect:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.read(), r

    class NoR(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, *a, **k):
            return None
    try:
        with urllib.request.build_opener(NoR).open(req, timeout=timeout) as r:
            return r.read(), r
    except urllib.error.HTTPError as e:
        return None, e


def simpan(src, jenis, nama, data, extra=''):
    h = hashlib.sha256(data).hexdigest()
    with KUNCI:
        if h in SEEN:
            log(f'  lekap {nama} (= {SEEN[h]})')
            return False
        os.makedirs(f'{ROOT}/{src}/{jenis}', exist_ok=True)
        with open(f'{ROOT}/{src}/{jenis}/{nama}', 'wb') as f:
            f.write(data)
        SEEN[h] = f'{src}/{jenis}/{nama}'
    log(f'  OK {src}/{jenis}/{nama} {len(data)/1048576:.2f} MB')
    return True


def edu_fetch(page_url):
    """Halaman kertas -> POST borang -> 303 -> PDF."""
    for cubaan in range(1, RETRY + 1):
        try:
            html = get(page_url)[0].decode('utf-8', 'ignore')
            m = re.search(r'action="(/files/trial-paper/[^"]+)"', html)
            if not m:
                return None, 'NO-FORM'
            action = m.group(1).replace('&amp;', '&')
            _, resp = get('https://edukaji.my' + action, data=b'',
                          headers={'Referer': page_url}, redirect=False)
            loc = getattr(resp, 'headers', {}).get('Location') if hasattr(resp, 'headers') else None
            if not loc:
                if cubaan < RETRY:
                    time.sleep(3 * cubaan)
                    continue
                return None, 'NO-303'
            data = get(loc)[0]
            if not data.startswith(b'%PDF'):
                return None, 'NOT-PDF'
            return data, None
        except Exception as e:
            if cubaan == RETRY:
                return None, f'{type(e).__name__}:{str(e)[:40]}'
            time.sleep(3 * cubaan)


def senarai_edu(listings, had):
    pages = set()
    mula = time.time()
    for u in listings:
        if time.time() - mula > had * 60:
            break
        try:
            pages.update(PAPER_RE.findall(get(u)[0].decode('utf-8', 'ignore')))
        except Exception as e:
            log('ERR senarai', u, str(e)[:50])
        time.sleep(0.2)
    pages = sorted(pages)
    return ([p for p in pages if 'skema' not in p],
            [p for p in pages if 'skema' in p])


def crawl_spm(had):
    BASE = 'https://trial.spmpaper.me/'

    def listing(d):
        html = get(BASE + '?dir=' + urllib.parse.quote(d, safe=''))[0].decode('utf-8', 'ignore')
        subs = {urllib.parse.unquote(x).replace('+', ' ') for x in re.findall(r'dir=([^"&]+)', html)}
        subs = {s for s in subs if s.startswith(d.rstrip('/') + '/') and s != d}
        pdfs = {urllib.parse.unquote(h) for h in re.findall(r'href="([^"]+\.pdf)"', html, re.I)}
        return sorted(subs), sorted(pdfs)

    mula = time.time()
    q = [(f'{y}/Matematik (Mathematics)', 1) for y in ('2024', '2025', '2026')]
    found = []
    while q and time.time() - mula < had * 60:
        d, depth = q.pop(0)
        try:
            subs, pdfs = listing(d)
        except Exception as e:
            log('ERR spm', d, str(e)[:50])
            continue
        if pdfs:
            found.append((d, pdfs))
        elif depth < 7:
            q.extend((s, depth + 1) for s in subs)
        time.sleep(0.2)
    return found, BASE


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--soalan', type=int, default=150, help='jumlah sasaran kertas soalan')
    ap.add_argument('--skema', type=int, default=100, help='jumlah sasaran skema')
    ap.add_argument('--pekerja', type=int, default=6, help='muat turun selari')
    ap.add_argument('--minit', type=int, default=60, help='had masa satu peringkat')
    ap.add_argument('--daftar', default='/tmp/opencode/all_urls.txt',
                    help='fail senarai URL laman edukaji (dari crawl peta laman)')
    args = ap.parse_args()

    for src in ('edu', 'spmpaper'):
        for sub in ('soalan', 'skema'):
            os.makedirs(f'{ROOT}/{src}/{sub}', exist_ok=True)
    for src in ('edu', 'spmpaper'):
        for sub in ('soalan', 'skema'):
            d = f'{ROOT}/{src}/{sub}'
            for f in sorted(os.listdir(d)):
                if f.endswith('.pdf'):
                    SEEN.setdefault(hashlib.sha256(open(f'{d}/{f}', 'rb').read()).hexdigest(),
                                    f'{src}/{sub}/{f}')

    sedia = sum(1 for _ in SEEN)
    log(f'--- sedia ada {sedia} fail unik | sasaran {args.soalan} soalan / {args.skema} skema ---')

    hasil = {'soalan': 0, 'skema': 0}
    gagal = []

    def kerja_edu(item):
        kind, url = item
        pid = url.rsplit('/', 1)[-1]
        nama = f'{pid}.pdf'
        jenis = 'skema' if 'skema' in pid else 'soalan'
        if os.path.exists(f'{ROOT}/edu/{jenis}/{nama}'):
            return None
        data, ralat = edu_fetch(url)
        if ralat:
            gagal.append(['edu', jenis, nama, ralat])
            log(f'  GAGAL {pid} ({ralat})')
            return None
        time.sleep(RATE)
        return ('edu', jenis, nama, data, url) if simpan('edu', jenis, nama, data, url) else None

    listings = []
    if os.path.exists(args.daftar):
        listings = [u.strip() for u in open(args.daftar)
                    if 'spm-trial-paper-download/mathematics' in u]
        listings = [u for u in listings if not re.search(r'/(all-all|all-[a-z]+|\d{4}-all)$', u)]
        listings = sorted(set(listings))
    else:
        log(f'AMARAN: {args.daftar} tiada — langkau edukaji')

    if listings:
        soalan, skema = senarai_edu(listings, args.minit)
        log(f'edu: {len(soalan)} soalan + {len(skema)} skema di laman')
        tugas = [('soalan', u) for u in soalan] + [('skema', u) for u in skema]
        tugas = [t for t in tugas
                 if not os.path.exists(f'{ROOT}/edu/'
                                       f'{"skema" if "skema" in t[1].rsplit("/", 1)[-1] else "soalan"}/'
                                       f'{t[1].rsplit("/", 1)[-1]}.pdf')]
        tugas = tugas[:max(0, args.soalan - sedia) + max(0, args.skema - sedia)]
        with ThreadPoolExecutor(max_workers=max(1, args.pekerja)) as ex:
            for r in ex.map(kerja_edu, tugas):
                if r:
                    hasil['soalan' if r[1] == 'soalan' else 'skema'] += 1
        log(f'selepas edu: +{hasil["soalan"]} soalan / +{hasil["skema"]} skema')

    jumlah_soalan = sum(1 for v in SEEN.values() if '/soalan/' in v)
    if jumlah_soalan < args.soalan:
        found, BASE = crawl_spm(args.minit)
        log(f'spmpaper: {len(found)} folder ber-PDF')
        tugas = []
        for d, pdfs in found:
            for p in pdfs:
                low = os.path.basename(p).lower()
                jenis = 'skema' if ('skema' in low or 'answer' in low) else 'soalan'
                nama = os.path.basename(p)
                if os.path.exists(f'{ROOT}/spmpaper/{jenis}/{nama}'):
                    continue
                tugas.append((jenis, nama, BASE + urllib.parse.quote(p.lstrip('/'), safe='/()')))

        def kerja_spm(item):
            jenis, nama, url = item
            for cubaan in range(1, RETRY + 1):
                try:
                    data = get(url)[0]
                    break
                except Exception as e:
                    data = None
                    if cubaan == RETRY:
                        gagal.append(['spmpaper', jenis, nama, str(e)[:40]])
                        log(f'  GAGAL spm {nama} {str(e)[:40]}')
                    else:
                        time.sleep(3 * cubaan)
            if not data or not data.startswith(b'%PDF'):
                return None
            time.sleep(RATE)
            return ('spmpaper', jenis, nama, data, url) if simpan('spmpaper', jenis, nama, data, url) else None

        with ThreadPoolExecutor(max_workers=max(1, args.pekerja)) as ex:
            for r in ex.map(kerja_spm, tugas):
                if r:
                    hasil['soalan' if r[1] == 'soalan' else 'skema'] += 1
        log(f'selepas spmpaper: +{hasil["soalan"]} soalan / +{hasil["skema"]} skema')

    for src in ('edu', 'spmpaper'):
        rec = []
        for sub in ('soalan', 'skema'):
            d = f'{ROOT}/{src}/{sub}'
            for f in sorted(os.listdir(d)):
                if not f.endswith('.pdf'):
                    continue
                h = hashlib.sha256(open(f'{d}/{f}', 'rb').read()).hexdigest()[:16]
                rec.append([src, sub, f, os.path.getsize(f'{d}/{f}'), h, ''])
        with open(f'{ROOT}/{src}/manifest.csv', 'w', newline='', encoding='utf-8') as f:
            w = csv.writer(f)
            w.writerow(['sumber', 'jenis', 'nama_fail', 'bytes', 'sha256_16', 'nota'])
            w.writerows(rec)

    jumlah, saiz = 0, 0
    for src in ('edu', 'spmpaper'):
        for sub in ('soalan', 'skema'):
            d = f'{ROOT}/{src}/{sub}'
            for f in os.listdir(d):
                if f.endswith('.pdf'):
                    jumlah += 1
                    saiz += os.path.getsize(f'{d}/{f}')
    ring = {'masa': time.strftime('%Y-%m-%d %H:%M:%S'), 'baru': hasil,
            'jumlah_pdf': jumlah, 'jumlah_MB': round(saiz / 1048576, 2),
            'gagal': gagal[-20:]}
    json.dump(ring, open(f'{ROOT}/ringkasan.json', 'w'), indent=2, ensure_ascii=False)
    log(f'=== SELESAI: +{hasil["soalan"]} soalan +{hasil["skema"]} skema | '
        f'total {jumlah} PDF / {ring["jumlah_MB"]} MB | gagal {len(gagal)} ===')


if __name__ == '__main__':
    main()
