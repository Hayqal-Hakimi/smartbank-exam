#!/usr/bin/env python3
"""tarik_spmtrial.py — ambil skema daripada arkib spmtrialpaper.com.

Laman itu menghurai satu Drive awam: /api/drive/all-files beri indeks penuh,
/api/drive/download/<id> beri PDF terus tanpa log masuk. Kita cuma ambil
**skema Matematik** (bukan Matematik Tambahan) dan buang fail yang kandungannya
sudah ada dalam korpus (sha256).

Guna:
  python3 tarik_spmtrial.py              # semua skema matematik
  python3 tarik_spmtrial.py --tahun 2024 2025
  python3 tarik_spmtrial.py --uji        # senarai sahaja, tiada muat turun
"""
import argparse
import hashlib
import json
import os
import re
import sys
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

AKAR = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
CORPUS = f'{AKAR}/corpus'
KERJA = f'{AKAR}/kerja'
SUMBER = os.environ.get('SPMTRIAL_SUMBER', 'spmtrial')
BASE = os.environ.get('SPMTRIAL_BASE', 'https://spmtrialpaper.com')
INDEKS_JSON = f'{KERJA}/spmtrial-index.json'
PEKERJA = int(os.environ.get('SPMTRIAL_PEKERJA', '4'))

SKEMA_RE = re.compile(r'skema|peraturan|jawapan|answer', re.I)
MATEMATIK_RE = re.compile(r'maths|matematik|mate\b', re.I)
BUKAN_MATEMATIK_RE = re.compile(r'add_?maths|tambahan|additional', re.I)
# dokumen huraian/koleksi arkib, bukan kertas peperiksaan
BUKAN_KERTAS_RE = re.compile(r'analisis topikal|pengenalan|koleksi', re.I)


def get(url, cubaan=3):
    for i in range(cubaan):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
            with urllib.request.urlopen(req, timeout=120) as r:
                return r.read()
        except Exception as e:
            if i == cubaan - 1:
                raise
            print(f'  cubaan {i + 1} gagal: {str(e)[:60]}')


def indeks():
    if os.path.exists(INDEKS_JSON):
        with open(INDEKS_JSON, encoding='utf-8') as f:
            return json.load(f)['files']
    d = json.loads(get(f'{BASE}/api/drive/all-files'))
    os.makedirs(KERJA, exist_ok=True)
    with open(INDEKS_JSON, 'w', encoding='utf-8') as f:
        json.dump(d, f)
    return d['files']


def fail_matematik(fs, tahun, jenis='skema'):
    """Tapis PDF Matematik ikut jenis: 'skema', 'soalan' atau 'semua'."""
    out = []
    for f in fs:
        if f.get('mimeType') != 'application/pdf':
            continue
        n = f['name']
        if (not MATEMATIK_RE.search(n) or BUKAN_MATEMATIK_RE.search(n)
                or BUKAN_KERTAS_RE.search(n)):
            continue
        skema = bool(SKEMA_RE.search(n))
        if jenis == 'skema' and not skema:
            continue
        if jenis == 'soalan' and skema:
            continue
        if tahun and not any(str(t) in n for t in tahun):
            continue
        out.append((f, 'skema' if skema else 'soalan'))
    return out


def sha256(path):
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for b in iter(lambda: f.read(1 << 20), b''):
            h.update(b)
    return h.hexdigest()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--tahun', nargs='*', default=[])
    ap.add_argument('--jenis', choices=('skema', 'soalan', 'semua'), default='skema')
    ap.add_argument('--uji', action='store_true', help='senarai sahaja')
    args = ap.parse_args()

    calon = fail_matematik(indeks(), args.tahun, args.jenis)
    print(f'{len(calon)} PDF matematik ({args.jenis}) dalam arkib'
          + (f' (tahun {args.tahun})' if args.tahun else ''))
    if args.uji:
        for f, _ in sorted(calon, key=lambda x: x[0]['name']):
            print(f"  {f['name'][:72]:<72} {int(f['size']) // 1024}KB")
        return

    # Hash PDF daripada sumber LAIN sahaja untuk elak simpan kandungan yang
    # sudah ada. SUMBER sendiri sengaja dikecualikan: fail yang sudah dimuat
    # turun sebelum ini mesti KEKAL, bukan dipadam sebagai "sama".
    sedia = {}
    for src in ('edu', 'spmpaper'):
        for sub in ('soalan', 'skema'):
            d = f'{CORPUS}/{src}/{sub}'
            if not os.path.isdir(d):
                continue
            for n in os.listdir(d):
                if n.endswith('.pdf'):
                    sedia[sha256(f'{d}/{n}')] = f'{src}/{sub}/{n}'

    baru, sama, gagal = [], [], []

    def satu(pasangan):
        f, jenis = pasangan
        nama = f['name']
        folder = f'{CORPUS}/{SUMBER}/{jenis}'
        os.makedirs(folder, exist_ok=True)
        path = f'{folder}/{nama}'
        if not (os.path.exists(path) and os.path.getsize(path) == int(f['size'])):
            q = urllib.parse.urlencode({'inline': 'true', 'name': nama})
            data = get(f"{BASE}/api/drive/download/{f['id']}?{q}")
            with open(path, 'wb') as fh:
                fh.write(data)
        h = sha256(path)
        if h in sedia:
            os.remove(path)
            return ('sama', f'{nama} = {sedia[h]}')
        return ('baru', nama)

    with ThreadPoolExecutor(PEKERJA) as ex:
        for status, mesej in ex.map(satu, calon):
            if status == 'baru':
                baru.append(mesej)
            else:
                sama.append(mesej)
            print(f'  [{status}] {mesej}')

    # Buang pendua DALAM sumber ini sahaja (dua entri indeks, kandungan sama).
    for jenis in ('soalan', 'skema'):
        d = f'{CORPUS}/{SUMBER}/{jenis}'
        if not os.path.isdir(d):
            continue
        ikut = {}
        for n in sorted(os.listdir(d)):
            if not n.endswith('.pdf'):
                continue
            h = sha256(f'{d}/{n}')
            if h in ikut:
                os.remove(f'{d}/{n}')
                sama.append(f'{n} = {SUMBER}/{jenis}/{ikut[h]}')
            else:
                ikut[h] = n

    print(f'\ntarik: {len(baru)} baharu, {len(sama)} sudah ada (sha256 sama) '
          f'-> {CORPUS}/{SUMBER}/')
    for n in sorted(sama):
        print(f'  sama: {n}')


if __name__ == '__main__':
    main()
