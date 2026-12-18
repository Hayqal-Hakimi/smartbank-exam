#!/usr/bin/env python3
"""Crop skema subjektif: penanda PDF (lapis teks) + OCR resolusi tinggi (imbasan).

    python3 alat/umum/skema_subjektif.py --semua
    python3 alat/umum/skema_subjektif.py --kertas 1728
    python3 alat/umum/skema_subjektif.py --keputusan 'edu:1728-kertas-2#1=terima|nota'

Sauh nombor soalan diambil dari skema (lajur kiri halaman): teks PDF jika ada;
jika tiada, OCR 2400 px (buang garis jadual, panel landskap, jalur sempit).
Rantaian nombor dipilih secara DP (lubang dan lompatan x didenda).
Crop = sauh unit ini hingga sauh unit seterusnya (mesti nombor berturutan);
unit terakhir hingga hujung dokumen. Tiada sauh/seterusnya => halaman penuh
`semak_manusia`, dihadkan `had_semakan` unit satu larian. Tiada pasangan PDF =>
log `kaedah=tiada` (unit dikekalkan). Tiada model; imej asal tidak diubah.
Log: kerja/umum/skema-subjektif.csv. Pratonton: kerja/umum/semakan-skema.html.
Keputusan manusia: kerja/umum/semak-keputusan.csv.  `terima` mengunci sauh/
crop yang disahkan; `tolak` menghitamkan calon sauh itu untuk larian seterusnya.
"""
import argparse
import csv
import datetime
import hashlib
import json
import os
import re
import shutil
import struct
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as ET
from concurrent.futures import ProcessPoolExecutor
from urllib.parse import quote

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import metrik

AKAR = metrik.AKAR
NS = '{http://www.w3.org/1999/xhtml}'
CFG = {
    # laluan (relatif pada AKAR; boleh mutlak)
    'unit_csv': os.environ.get('SKEMA_UNIT_CSV', 'bank/unit-guna.csv'),
    'pasangan_csv': os.environ.get('SKEMA_PASANGAN_CSV', 'kerja/pasangan.csv'),
    'manual_csv': os.environ.get('SKEMA_MANUAL_CSV', 'kerja/pasangan-manual.csv'),
    'corpus_dir': os.environ.get('SKEMA_CORPUS_DIR', 'corpus'),
    'keluar_dir': os.environ.get('SKEMA_KELUAR_DIR', 'bank/skema-subjektif'),
    'log': os.environ.get('SKEMA_LOG', 'kerja/umum/skema-subjektif.csv'),
    'keputusan_csv': os.environ.get('SKEMA_KEPUTUSAN_CSV', 'kerja/umum/semak-keputusan.csv'),
    'pratonton_html': os.environ.get('SKEMA_PRATONTON_HTML', 'kerja/umum/semakan-skema.html'),
    'tmp_dir': os.environ.get('SKEMA_TMP_DIR', '/tmp/opencode'),
    'cache_dir': os.environ.get('SKEMA_CACHE_DIR', '/tmp/opencode/skema-cache'),
    # penanda (nilai sama dengan penanda5 supaya cache OCR boleh diguna semula)
    'skala_ocr': 2400,
    'skala_crop': 1500,
    'kualiti': 82,
    'nombor_maks': 99,
    'pinggir_atas': 0.04,
    'pinggir_bawah': 0.06,
    'lajur_kiri': 0.24,
    'lajur_sub': 0.38,
    'tol_x': 0.045,
    'lubang_denda': 0.8,
    'pad': 12,
    'psm_strip': 6,
    'strip_pecahan': 0.32,
    'skala_strip': 1.5,
    'gutter_min': 0.01,
    'gutter_ink': 0.004,
    'lebar_gutter_landskap': 1.15,
    'tol_margin': 0.035,
    'buf_row_y': 0.015,
    'lajur_margin': 0.30,
    'lebar_narrow': 0.20,
    'narrow_skala': 1.5,
    'lebar_tepi': 0.12,
    'tepi_skala': 1.5,
    'tol_baris_y': 0.014,
    'denda_lubang': 0.85,
    'denda_x': 5.0,
    'ambang_x': 0.03,
    'had_denda_x': 1.5,
    # larian
    # 0 = tiada had: semua unit tanpa sauh dipaparkan untuk semakan manusia
    'had_semakan': int(os.environ.get('SKEMA_HAD_SEMAKAN', '0')),
    'pekerja': int(os.environ.get('SKEMA_PEKERJA', '4')),
}
LAJUR = ['unit_id', 'kertas', 'skema', 'keluar', 'status', 'kaedah',
         'halaman', 'nota']
LAJUR_KEPUTUSAN = ['masa', 'unit_id', 'kertas', 'keputusan', 'nota',
                   'halaman', 'kaedah', 'sauh_hal', 'sauh_y', 'sauh_teks', 'keluar']
# corak longgar: 6., 6 (a), 6.(a)(i), 13(@), 8(:), ...; angka palsu (2.5, 39°,
# 10 + 12) masih ditolak kerana hanya aksara penanda dibenarkan.
MAIN_RE = re.compile(
    r'^[(\[{]?(\d{1,2})(?:'
    r'(?:(?:[.)]?\s*\(\s*(?:[a-dA-D]\s*|[ivxIVX]{1,4}|[^\w\s\d]|)\s*\)?|'
    r'[.)]\s*(?:[a-d]|[ivx]{1,4})\s*\)?)){1,3}'
    r'[)\].:,}]?|[)\].:,}]?)'
    r'$')
# OCR kadang baca (a) jadi (2)/(@), (i) jadi (0)/(1)/(l): corak kedua hanya
# untuk halaman OCR, masih wajib ada kurungan/suffix penanda.
MAIN_OCR_RE = re.compile(
    r'^[(\[{]?(\d{1,2})(?:'
    r'(?:(?:[.)]?\s*\(\s*(?:[a-dA-D2]\s*|[iIlLvVxX10]{1,4}|[^\w\s\d]|)\s*\)?|'
    r'[.)]\s*(?:[a-dA-D2]|[iIlLvVxX10]{1,4})\s*\)?)){1,3}'
    r'[)\].:,}]?|[)\].:,}]?)'
    r'$')
SUB_RE = re.compile(
    r'^(?:\(([a-dA-D])\)|([a-dA-D])[.)]|\(([ivxIVX]{1,4})\)|([ivxIVX]{1,4})[.)])$')
KUNCI_RE = re.compile(r'^[A-D][.)]?$')
# nombor kosong (tanpa teks jawapan sebaris) hanya dipakai untuk isian jurang
BARE_RE = re.compile(r'^[(\[{]?(\d{1,2})[)\].:,}]?$')


def laluan(p):
    return p if os.path.isabs(p) else os.path.join(AKAR, p)


def baca_csv(p):
    fp = laluan(p)
    if not os.path.exists(fp):
        return []
    with open(fp, newline='', encoding='utf-8') as f:
        return list(csv.DictReader(f))


def nama_fail(unit_id):
    return re.sub(r'[^A-Za-z0-9#-]+', '-', unit_id).strip('-') + '.jpg'


def jalan(cmd, timeout=300):
    env = dict(os.environ, OMP_THREAD_LIMIT='1')
    return subprocess.run(cmd, capture_output=True, text=True, timeout=timeout, env=env)


def kunci_cache(pdf, *lain):
    st = os.stat(pdf)
    s = '|'.join([os.path.abspath(pdf), str(st.st_size), str(int(st.st_mtime)),
                  *map(str, lain)])
    return hashlib.sha1(s.encode()).hexdigest()[:20]


def bil_halaman(pdf):
    r = jalan(['pdfinfo', pdf], timeout=60)
    for b in r.stdout.splitlines():
        if b.startswith('Pages:'):
            return int(b.split()[1])
    return 0


def baca_teks(pdf):
    r = jalan(['pdftotext', '-bbox-layout', pdf, '-'], timeout=180)
    if r.returncode:
        return {}
    try:
        root = ET.fromstring(r.stdout)
    except ET.ParseError:
        return {}
    hasil = {}
    for pi, pg in enumerate(root.iter(NS + 'page'), 1):
        W, H = float(pg.get('width')), float(pg.get('height'))
        lines = []
        for ln in pg.iter(NS + 'line'):
            ws = []
            for w in ln.iter(NS + 'word'):
                t = (w.text or '').strip()
                if t:
                    ws.append({'x': float(w.get('xMin')), 'y': float(w.get('yMin')),
                               'x2': float(w.get('xMax')), 'y2': float(w.get('yMax')),
                               't': t})
            if ws:
                lines.append({'ws': ws})
        hasil[pi] = {'W': W, 'H': H, 'lines': lines, 'kaedah': 'teks',
                     'panel': [(0.0, 1.0)]}
    return hasil


def render_png(pdf, no_hal, skala):
    os.makedirs(CFG['cache_dir'], exist_ok=True)
    cache = os.path.join(CFG['cache_dir'],
                         kunci_cache(pdf, 'png', no_hal, skala) + '.png')
    if not os.path.exists(cache):
        tmp = cache + f'.tmp-{os.getpid()}'
        r = jalan(['pdftoppm', '-f', str(no_hal), '-l', str(no_hal),
                   '-scale-to', str(skala), '-gray', '-png', '-singlefile', pdf, tmp],
                  timeout=180)
        if r.returncode or not os.path.exists(tmp + '.png'):
            return None
        os.replace(tmp + '.png', cache)
    return cache


def baca_ocr(pdf, no_hal, cfg):
    os.makedirs(cfg['cache_dir'], exist_ok=True)
    kunci = kunci_cache(pdf, 'ocr5', no_hal, cfg['skala_ocr'], cfg['strip_pecahan'],
                        cfg['skala_strip'], cfg['psm_strip'], cfg['lebar_narrow'],
                        cfg['narrow_skala'], cfg['lebar_tepi'], cfg['tepi_skala'])
    cache = os.path.join(cfg['cache_dir'], kunci + '.json')
    if os.path.exists(cache):
        with open(cache, encoding='utf-8') as f:
            return json.load(f)
    png = render_png(pdf, no_hal, cfg['skala_ocr'])
    if not png:
        return {'W': 0, 'H': 0, 'lines': [], 'narrow': [], 'tepi': [],
                'panel': [(0, 1)], 'kaedah': 'gagal'}
    import cv2
    import numpy as np
    img = cv2.imread(png, cv2.IMREAD_GRAYSCALE)
    if img is None:
        return {'W': 0, 'H': 0, 'lines': [], 'narrow': [], 'tepi': [],
                'panel': [(0, 1)], 'kaedah': 'gagal'}
    H, W = img.shape
    panel = [(0.0, 1.0)]
    if W / H > cfg['lebar_gutter_landskap']:
        gelap = (img < 128).astype(np.uint8)
        ink = gelap[int(H * 0.05):int(H * 0.95)].mean(axis=0)
        a, b = int(W * 0.30), int(W * 0.70)
        runs, mula = [], None
        for x in range(a, b):
            if ink[x] <= cfg['gutter_ink']:
                if mula is None:
                    mula = x
            elif mula is not None:
                runs.append((mula, x - 1))
                mula = None
        if mula is not None:
            runs.append((mula, b - 1))
        runs = [(x0, x1) for x0, x1 in runs
                if (x1 - x0 + 1) / W >= cfg['gutter_min']]
        if runs:
            g = max(runs, key=lambda r: r[1] - r[0] + 1)
            gx = (g[0] + g[1]) / (2.0 * W)
            panel = [(0.0, gx), (gx, 1.0)]
    lines, narrow, tepi = [], [], []
    for pi, (p0, p1) in enumerate(panel):
        x0, x1 = int(W * p0), int(W * p1)
        pw = x1 - x0
        for jenis, frac, sk, psm, simpan in (
                ('lebar', cfg['strip_pecahan'], cfg['skala_strip'],
                 cfg['psm_strip'], lines),
                ('narrow', cfg['lebar_narrow'], cfg['narrow_skala'],
                 cfg['psm_strip'], narrow),
                ('tepi', cfg['lebar_tepi'], cfg['tepi_skala'],
                 cfg['psm_strip'], tepi)):
            nx1 = min(x1, x0 + int(pw * frac))
            st = img[:, x0:nx1]
            sh, sw = st.shape
            bw = cv2.threshold(st, 0, 255,
                               cv2.THRESH_BINARY_INV + cv2.THRESH_OTSU)[1]
            hor = cv2.morphologyEx(bw, cv2.MORPH_OPEN, cv2.getStructuringElement(
                cv2.MORPH_RECT, (max(10, int(sw * 0.55)), 1)))
            ver = cv2.morphologyEx(bw, cv2.MORPH_OPEN, cv2.getStructuringElement(
                cv2.MORPH_RECT, (1, max(10, int(sh * 0.30)))))
            mask = cv2.dilate(cv2.bitwise_or(hor, ver), np.ones((3, 3), np.uint8))
            bersih = st.copy()
            bersih[mask > 0] = 255
            if sk != 1.0:
                bersih = cv2.resize(bersih, None, fx=sk, fy=sk,
                                    interpolation=cv2.INTER_CUBIC)
            fp = os.path.join(cfg['cache_dir'],
                              f'tmp-{os.getpid()}-{no_hal}-{pi}-{jenis}.png')
            cv2.imwrite(fp, bersih)
            r = jalan(['tesseract', fp, 'stdout', '--psm', str(psm), 'tsv'],
                      timeout=180)
            try:
                os.remove(fp)
            except OSError:
                pass
            groups = {}
            for baris in (r.stdout or '').splitlines()[1:]:
                c = baris.split('\t')
                if len(c) < 12 or c[0] != '5' or not c[11].strip():
                    continue
                try:
                    x, y, ww, hh = int(c[6]), int(c[7]), int(c[8]), int(c[9])
                except ValueError:
                    continue
                k = (c[2], c[3], c[4])
                groups.setdefault(k, []).append({
                    'x_full': (x0 + x / sk) / W,
                    'y': (y / sk) / H,
                    'x2': (x0 + (x + ww) / sk) / W,
                    'y2': ((y + hh) / sk) / H,
                    'x': (x / sk) / sw if sw else 0.0,
                    't': c[11].strip(),
                })
            for g in groups.values():
                g.sort(key=lambda w: w['x_full'])
                simpan.append({'ws': g, 'panel': pi, 'p0': p0, 'p1': p1})
    hasil = {'W': W, 'H': H, 'lines': lines, 'narrow': narrow, 'tepi': tepi,
             'panel': panel, 'kaedah': 'ocr'}
    sementara = cache + f'.tmp-{os.getpid()}'
    with open(sementara, 'w', encoding='utf-8') as f:
        json.dump(hasil, f)
    os.replace(sementara, cache)
    return hasil


def ambil_halaman(pdf, cfg):
    teks = baca_teks(pdf)
    n = bil_halaman(pdf)
    out = {}
    for i in range(1, n + 1):
        pg = teks.get(i)
        if pg and len(pg['lines']) >= 4:
            pg['narrow'] = []
            pg['tepi'] = []
            for ln in pg['lines']:
                ln['panel'] = 0
                ln['p0'], ln['p1'] = 0.0, 1.0
                for w in ln['ws']:
                    w['x_full'] = w['x'] / pg['W']
                    w['y'] = w['y'] / pg['H']
                    w['y2'] = w['y2'] / pg['H']
                    w['x'] = w['x'] / pg['W']
            out[i] = pg
        else:
            out[i] = baca_ocr(pdf, i, cfg)
    return out


def _semua_baris(pg):
    return (list(pg.get('lines', [])) + list(pg.get('narrow', [])) +
            list(pg.get('tepi', [])))


def _tok(t):
    return t.strip().strip('|!*_~')


def _kunci_di_baris(semua, panel, yg, xg, cfg):
    for ln in semua:
        if ln['panel'] != panel:
            continue
        for w in ln['ws']:
            if abs(w['y'] - yg) <= cfg['tol_baris_y'] and 0 < w['x_full'] - xg <= 0.12:
                if KUNCI_RE.match(_tok(w['t'])):
                    return True
    return False


def _ada_kandungan(semua, panel, yg, xg, cfg):
    for ln in semua:
        if ln['panel'] != panel:
            continue
        for w in ln['ws']:
            dy = w['y'] - yg
            if -cfg['tol_baris_y'] <= dy <= cfg['tol_baris_y'] + 0.022 and w['x_full'] - xg > 0.012:
                if re.search(r'[A-Za-z0-9]', _tok(w['t'])):
                    return True
    return False


def calon_halaman(pg, cfg, maks_no=None):
    if not pg or not pg.get('W') or not pg.get('H'):
        return [], []
    utama, sub = [], []
    kaedah = pg.get('kaedah', '')
    corak = MAIN_OCR_RE if kaedah == 'ocr' else MAIN_RE
    semua = _semua_baris(pg)
    for ln in semua:
        ws = ln['ws']
        if not ws:
            continue
        ws.sort(key=lambda w: w['x_full'])
        p = ln['panel']
        lebar = max(1e-6, ln['p1'] - ln['p0'])
        for w in ws:
            xr_w = (w['x_full'] - ln['p0']) / lebar
            if xr_w > cfg['lajur_sub']:
                continue
            ts = _tok(w['t'])
            m = SUB_RE.match(ts)
            if m and not KUNCI_RE.match(ts):
                sub.append({'panel': p, 'xg': w['x_full'], 'yg': w['y'],
                            'xr': xr_w,
                            'jenis': next(g for g in m.groups() if g).lower()})
        t0 = None
        for w in ws:
            if re.match(r'^[\W_]+$', w['t'].strip()):
                continue
            t0 = w
            break
        if t0 is None:
            continue
        xg, yg = t0['x_full'], t0['y']
        xr_panel = (xg - ln['p0']) / lebar
        if xr_panel > cfg['lajur_kiri']:
            continue
        if not (cfg['pinggir_atas'] <= yg <= 1 - cfg['pinggir_bawah']):
            continue
        m = corak.match(_tok(t0['t']))
        if not m and kaedah != 'ocr':
            m = MAIN_OCR_RE.match(_tok(t0['t']))
        if not m:
            continue
        no = int(m.group(1))
        had = cfg['nombor_maks'] if maks_no is None else min(cfg['nombor_maks'], maks_no)
        if not 1 <= no <= had:
            continue
        if _kunci_di_baris(semua, p, yg, xg, cfg):
            continue
        if kaedah == 'ocr' and not _ada_kandungan(semua, p, yg, xg, cfg):
            continue
        utama.append({'no': no, 'panel': p, 'p0': ln['p0'],
                      'xg': xg, 'yg': yg, 'xr': xr_panel, 'yr': yg,
                      'teks': ' '.join(w['t'] for w in ws)[:70]})
    bersih = []
    for c in sorted(utama, key=lambda c: (c['no'], c['xg'], c['yg'])):
        if any(d['no'] == c['no'] and d['panel'] == c['panel'] and
               abs(d['yg'] - c['yg']) <= 0.012 for d in bersih):
            continue
        bersih.append(c)
    return bersih, sub


def calon_nombor_kosong(pg, cfg, maks_no=None):
    """Token nombor tanpa teks jawapan sebaris; hanya untuk isian jurang."""
    if not pg or not pg.get('W') or not pg.get('H'):
        return []
    if pg.get('kaedah') != 'ocr':
        return []
    semua = _semua_baris(pg)
    had = cfg['nombor_maks'] if maks_no is None else min(cfg['nombor_maks'], maks_no)
    keluar, res = [], set()
    for ln in semua:
        ws = sorted(ln['ws'], key=lambda w: w['x_full'])
        if not ws:
            continue
        t0 = ws[0]
        m = BARE_RE.match(_tok(t0['t']))
        if not m:
            continue
        no = int(m.group(1))
        if not 1 <= no <= had:
            continue
        lebar = max(1e-6, ln['p1'] - ln['p0'])
        xg, yg = t0['x_full'], t0['y']
        xr = (xg - ln['p0']) / lebar
        if xr > 0.18:
            continue
        if not (cfg['pinggir_atas'] <= yg <= 1 - cfg['pinggir_bawah']):
            continue
        if _kunci_di_baris(semua, ln['panel'], yg, xg, cfg):
            continue
        if _ada_kandungan(semua, ln['panel'], yg, xg, cfg):
            continue
        kunci = (no, ln['panel'], round(xg, 3), round(yg, 3))
        if kunci in res:
            continue
        res.add(kunci)
        keluar.append({'no': no, 'panel': ln['panel'], 'p0': ln['p0'],
                       'xg': xg, 'yg': yg, 'xr': xr, 'yr': yg,
                       'teks': ' '.join(w['t'] for w in ws)[:70]})
    return keluar


def pilih_rantaian(semua, cfg):
    if not semua:
        return {}
    cand = sorted(semua, key=lambda c: (c['hal'], c['panel'], c['yg'], c['xg']))
    n = len(cand)
    skor = [-1e9] * n
    lalu = [-1] * n
    for i in range(n):
        ci = cand[i]
        skor[i] = 3.0 - cfg['denda_lubang'] * max(0, ci['no'] - 1)
        for j in range(i):
            cj = cand[j]
            if skor[j] <= -1e8:
                continue
            dno = ci['no'] - cj['no']
            if dno < 1:
                continue
            pen_gap = cfg['denda_lubang'] * (dno - 1)
            dx = abs(ci['xg'] - cj['xg'])
            pen_x = 0.0 if dx <= cfg['ambang_x'] else min(
                cfg['had_denda_x'], cfg['denda_x'] * (dx - cfg['ambang_x']))
            nilai = skor[j] + 1.0 - pen_gap - pen_x
            if nilai > skor[i]:
                skor[i] = nilai
                lalu[i] = j
    terbaik = max(range(n), key=lambda i: (skor[i], cand[i]['no']))
    if skor[terbaik] <= -1e8:
        return {}
    rantaian = []
    i = terbaik
    while i != -1:
        rantaian.append(cand[i])
        i = lalu[i]
    rantaian.reverse()
    dipilih = {}
    for c in rantaian:
        dipilih.setdefault(c['no'], c)
    return dipilih


def cari_penanda(pdf, cfg, maks_no=None, ditolak=None):
    hal = ambil_halaman(pdf, cfg)
    tolak = [(int(a), int(b), float(c)) for a, b, c in (ditolak or [])]
    semua, semua_sub = [], []
    for pn in sorted(hal):
        cal, sub = calon_halaman(hal[pn], cfg, maks_no)
        if tolak:
            cal = [c for c in cal if not any(
                c['no'] == no and pn == hp and abs(c['yg'] - hy) <= 0.025
                for no, hp, hy in tolak)]
        for c in cal:
            c['hal'] = pn
            c['kaedah'] = hal[pn].get('kaedah', '')
        for s in sub:
            s['hal'] = pn
        semua.extend(cal)
        semua_sub.extend(sub)
    dipilih = pilih_rantaian(semua, cfg)
    # isian jurang: hanya token nombor kosong tunggal yang ketat antara sauh
    # jiran prev<n<nxt; tidak menambah/ubah sauh yang sudah ada
    kosong = []
    for pn in sorted(hal):
        for c in calon_nombor_kosong(hal[pn], cfg, maks_no):
            c['hal'] = pn
            kosong.append(c)
    ada = set(dipilih)
    for no in sorted(ada):
        for jiran in (no - 1, no + 1):
            if jiran < 1 or jiran in dipilih:
                continue
            prev, nxt = dipilih.get(jiran - 1), dipilih.get(jiran + 1)
            if not prev or not nxt:
                continue
            kcand = {(c['no'], c['hal'], c['panel']): c for c in kosong}
            calon = [c for (n2, _, _), c in kcand.items() if n2 == jiran and
                     (prev['hal'], prev['panel'], prev['yg']) <
                     (c['hal'], c['panel'], c['yg']) <
                     (nxt['hal'], nxt['panel'], nxt['yg'])]
            if len(calon) != 1:
                continue
            c = calon[0]
            if any(c['no'] == no2 and c['hal'] == hp and
                   abs(c['yg'] - hy) <= 0.025 for no2, hp, hy in tolak):
                continue
            dipilih[jiran] = c
    dipilih = {no: dipilih[no] for no in sorted(dipilih)}
    per_unit = {}
    for s in sorted(semua_sub, key=lambda s: (s['hal'], s['panel'], s['yg'])):
        utama = [a for a in dipilih.values()
                 if (a['hal'], a['panel'], a['yg']) <= (s['hal'], s['panel'], s['yg'])]
        if utama:
            a = max(utama, key=lambda a: (a['hal'], a['panel'], a['yg']))
            per_unit.setdefault(a['no'], []).append(s['jenis'])
    return {'anchor': {no: dipilih[no] for no in sorted(dipilih)},
            'sub': per_unit, 'halaman': hal,
            'n_hal': max(hal) if hal else 0}


def render_halaman(pdf, tmp):
    prefix = os.path.join(tmp, 'hal')
    r = jalan(['pdftoppm', '-scale-to', str(CFG['skala_crop']), '-jpeg',
               '-jpegopt', f"quality={CFG['kualiti']}", pdf, prefix], timeout=600)
    if r.returncode:
        raise RuntimeError('pdftoppm: ' + (r.stderr or '')[-160:])
    pages = []
    for nama in os.listdir(tmp):
        m = re.fullmatch(r'hal-(\d+)\.jpg', nama)
        if m:
            pages.append((int(m.group(1)), os.path.join(tmp, nama)))
    pages.sort()
    if not pages:
        raise RuntimeError('pdftoppm: tiada halaman')
    return pages


def tulis_imej(segmen, keluar, cfg, tmp):
    if not segmen:
        raise RuntimeError('segmen kosong')
    keping = []
    for i, (src, y0, y1) in enumerate(segmen):
        dim = jalan(['magick', src, '-format', '%w %h', 'info:']).stdout.split()
        if len(dim) != 2:
            raise RuntimeError('magick identify gagal')
        w, h = map(int, dim)
        y0 = max(0, min(y0, h - 1))
        tinggi = h - y0 if y1 is None else max(1, min(y1, h) - y0)
        dst = os.path.join(tmp, f'keping-{i}.jpg')
        r = jalan(['magick', src, '-crop', f'{w}x{tinggi}+0+{y0}', '+repage',
                   '-quality', str(cfg['kualiti']), dst])
        if r.returncode:
            raise RuntimeError('magick crop: ' + (r.stderr or '')[-160:])
        keping.append(dst)
    os.makedirs(os.path.dirname(keluar), exist_ok=True)
    sementara = keluar + f'.tmp-{os.getpid()}.jpg'
    cmd = ['magick', *keping]
    if len(keping) > 1:
        cmd.append('-append')
    cmd += ['-strip', '-quality', str(cfg['kualiti']), sementara]
    r = jalan(cmd)
    if r.returncode or not os.path.exists(sementara) or os.path.getsize(sementara) == 0:
        raise RuntimeError('magick cantum: ' + (r.stderr or '')[-160:])
    os.replace(sementara, keluar)


def crob_segmen(no, anchor, cfg, pages):
    """Pulangkan (segmen, kaedah, nota);None = perlu fallback halaman penuh."""
    peta = dict(pages)
    semua_hal = [h for h, _ in pages]
    a = anchor.get(no)
    if a is None:
        return None, 'sauh_hilang'
    lain = sorted(n for n in anchor if n > no)
    b = anchor.get(no + 1)
    y0n = a['yr']
    if b is not None and not (b['hal'] < a['hal'] or
                              (b['hal'] == a['hal'] and b['yr'] <= y0n)):
        h1, y1n = b['hal'], b['yr']
        nota = ''
    elif not lain:
        h1, y1n, nota = semua_hal[-1], None, 'akhir_dokumen'
    else:
        return None, 'sauh_seterusnya_lompat'
    seg = []
    for h in semua_hal:
        if not a['hal'] <= h <= h1:
            continue
        dim = jalan(['magick', peta[h], '-format', '%w %h', 'info:']).stdout.split()
        if len(dim) != 2:
            raise RuntimeError('magick identify gagal')
        w, hpx = map(int, dim)
        atas = max(0, int(y0n * hpx) - cfg['pad']) if h == a['hal'] else 0
        bawah = int(y1n * hpx) if (y1n is not None and h == h1) else None
        if bawah is not None and bawah <= atas:
            return None, 'sempadan_y_ragu'
        seg.append((peta[h], atas, bawah))
    return seg, nota


def halaman_penuh_span(no, anchor, n_hal):
    sebelum = [n for n in anchor if n < no]
    berikut = [n for n in anchor if n > no]
    h0 = anchor[max(sebelum)]['hal'] if sebelum else 1
    h1 = anchor[min(berikut)]['hal'] if berikut else n_hal
    return h0, h1


def baris_asas(row):
    return {'unit_id': row['unit_id'], 'kertas': row['kertas'], 'skema': '',
            'keluar': '', 'status': 'semak_manusia', 'kaedah': 'tiada',
            'halaman': '', 'nota': ''}


def pasangan_untuk(rows):
    manual = {r['kertas']: r['skema'] for r in baca_csv(CFG['manual_csv'])
              if r.get('kertas') and r.get('skema')}
    auto = {}
    for r in baca_csv(CFG['pasangan_csv']):
        if r.get('status') == 'auto' and r.get('kertas') not in auto:
            auto[r['kertas']] = r['skema']
    auto.update(manual)
    return auto


def indeks_skema():
    hasil = {}
    corpus = laluan(CFG['corpus_dir'])
    if not os.path.isdir(corpus):
        return hasil
    for src in sorted(os.listdir(corpus)):
        folder = os.path.join(corpus, src, 'skema')
        if not os.path.isdir(folder):
            continue
        for nama in sorted(os.listdir(folder)):
            if nama.lower().endswith('.pdf'):
                hasil[(src, nama)] = os.path.join(folder, nama)
    return hasil


def cari_pdf_skema(indeks, sumber, nama):
    """PDF skema dalam folder sumber kertas; fallback nama unik merentas corpus."""
    pdf = indeks.get((sumber, nama))
    if pdf:
        return pdf
    return next((p for (_, n), p in indeks.items() if n == nama), None)


def baca_keputusan(cfg):
    """Keputusan manusia: terima/tolak ikut unit_id."""
    hasil = {}
    for r in baca_csv(cfg['keputusan_csv']):
        if r.get('unit_id'):
            hasil[r['unit_id']] = r
    return hasil


def _sauh_terima(r):
    try:
        hal, y = int(str(r.get('sauh_hal', '')).strip()), float(str(r.get('sauh_y', '')).strip())
        return hal, y
    except (TypeError, ValueError):
        return None


def _tolak_sauh(rows, kertas):
    out = []
    for r in rows:
        if r.get('kertas') != kertas or r.get('keputusan') != 'tolak':
            continue
        try:
            no = int(str(r.get('unit_id', '')).rsplit('#', 1)[-1])
            hal = int(str(r.get('sauh_hal', '')).strip())
            y = float(str(r.get('sauh_y', '')).strip())
        except (TypeError, ValueError):
            continue
        out.append((no, hal, y))
    return out


def proses_kertas(rows, pasangan, indeks, cfg):
    """Crop semua unit bersauh; pulangkan (baris, calon_halaman_penuh)."""
    sumber, nama = rows[0]['kertas'].split('/', 1)
    skema = pasangan.get(nama, '')
    if not skema:
        return [dict(baris_asas(r), nota='pasangan_tiada_atau_ragu') for r in rows], []
    pdf = cari_pdf_skema(indeks, sumber, skema)
    if not pdf:
        return [dict(baris_asas(r), skema=skema, nota='pdf_skema_tiada') for r in rows], []
    stem = os.path.splitext(nama)[0]
    by_no = {int(r['unit_id'].rsplit('#', 1)[-1]): r for r in rows}
    kep = baca_keputusan(cfg)
    tolak = _tolak_sauh(kep.values(), rows[0]['kertas'])
    try:
        h = cari_penanda(pdf, cfg, max(by_no), tolak)
    except Exception as e:
        return [dict(baris_asas(r), skema=skema, status='gagal',
                     nota=('penanda: ' + str(e))[-180:]) for r in rows], []
    anchor = h['anchor']
    # sauh yang manusia sudah terima dikunci semula untuk larian berikutnya
    for no, r in by_no.items():
        d = kep.get(r['unit_id'])
        if not d or d.get('keputusan') != 'terima':
            continue
        st = _sauh_terima(d)
        if st and st[0] in (h.get('halaman') or {}) and st[0] > 0:
            anchor[no] = {'no': no, 'hal': st[0], 'yr': st[1], 'yg': st[1],
                          'xg': 0.05, 'panel': 0, 'xr': 0.05,
                          'p0': 0.0, 'p1': 1.0,
                          'teks': (d.get('sauh_teks') or '')[:70]}
    os.makedirs(cfg['tmp_dir'], exist_ok=True)
    tmp = tempfile.mkdtemp(prefix='skema-', dir=cfg['tmp_dir'])
    try:
        pages = render_halaman(pdf, tmp)
    except Exception as e:
        shutil.rmtree(tmp, ignore_errors=True)
        return [dict(baris_asas(r), skema=skema, status='gagal',
                     nota=str(e)[-180:]) for r in rows], []
    hasil, penuh = [], []
    try:
        for no in sorted(by_no):
            row = by_no[no]
            b = dict(baris_asas(row), skema=skema)
            try:
                d = kep.get(row['unit_id'])
                if (d and d.get('keputusan') == 'terima' and d.get('keluar')
                        and os.path.isfile(laluan(d['keluar']))):
                    b.update(keluar=d['keluar'], status='ok',
                             kaedah=d.get('kaedah') or 'diterima',
                             halaman=d.get('halaman') or '',
                             nota='manusia:terima')
                    hasil.append(b)
                    continue
                seg, nota = crob_segmen(no, anchor, cfg, pages)
                if seg is None:
                    h0, h1 = halaman_penuh_span(no, anchor, h['n_hal'])
                    penuh.append({'unit_id': row['unit_id'], 'kertas': row['kertas'],
                                  'skema': skema, 'pdf': pdf, 'sumber': sumber,
                                  'stem': stem, 'h0': h0, 'h1': h1, 'nota': nota})
                    hasil.append(b)
                    continue
                keluar = os.path.join(laluan(cfg['keluar_dir']), sumber, stem,
                                      nama_fail(row['unit_id']))
                tulis_imej(seg, keluar, cfg, tmp)
                digunakan = {fp for fp, _, _ in seg}
                b.update(keluar=os.path.relpath(keluar, AKAR), status='ok',
                         kaedah='crop',
                         halaman=','.join(str(pg) for pg, fp in pages if fp in digunakan),
                         nota=nota)
            except Exception as e:
                b.update(status='gagal', nota=str(e)[-180:])
            hasil.append(b)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    return hasil, penuh


def crop_halaman_penuh(p, cfg):
    """Fallback halaman penuh (h0..h1) untuk satu calon `semak_manusia`."""
    sumber, stem = p['sumber'], p['stem']
    b = {'unit_id': p['unit_id'], 'kertas': p['kertas'], 'skema': p['skema'],
         'keluar': '', 'status': 'semak_manusia', 'kaedah': 'halaman_penuh',
         'halaman': '', 'nota': p['nota']}
    os.makedirs(cfg['tmp_dir'], exist_ok=True)
    tmp = tempfile.mkdtemp(prefix='skema-penuh-', dir=cfg['tmp_dir'])
    try:
        pages = render_halaman(p['pdf'], tmp)
        peta = dict(pages)
        seg = [(peta[h], 0, None) for h, _ in pages if p['h0'] <= h <= p['h1']]
        if not seg:
            raise RuntimeError('halaman kosong')
        keluar = os.path.join(laluan(cfg['keluar_dir']), sumber, stem,
                              nama_fail(p['unit_id']))
        tulis_imej(seg, keluar, cfg, tmp)
        b.update(keluar=os.path.relpath(keluar, AKAR),
                 halaman=','.join(str(h) for h, _ in pages
                                  if p['h0'] <= h <= p['h1']))
    except Exception as e:
        b.update(status='gagal', kaedah='tiada', nota=str(e)[-180:])
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    return b


def tulis_pratonton(rows, cfg):
    """HTML ringan (lazy img) untuk unit `semak_manusia` yang ada crop/tiada."""
    fp = laluan(cfg['pratonton_html'])
    os.makedirs(os.path.dirname(fp), exist_ok=True)
    semak = [r for r in rows if r['status'] == 'semak_manusia']
    asal = os.path.dirname(fp)
    baris = []
    for r in semak:
        img = ''
        if r['keluar']:
            rel = quote(os.path.relpath(laluan(r['keluar']), asal))
            img = f'<img loading="lazy" src="{rel}" alt="{r["unit_id"]}">'
        sub = os.path.basename(r['kertas'])
        baris.append(
            f'<tr><td>{r["unit_id"]}</td><td>{sub}</td><td>{r["kaedah"]}</td>'
            f'<td>{r["halaman"]}</td><td>{r["nota"]}</td><td>{img}</td></tr>')
    html = (
        '<!doctype html><meta charset="utf-8"><title>Semakan skema subjektif</title>'
        '<style>body{font:13px sans-serif;margin:16px}table{border-collapse:collapse}'
        'td{border:1px solid #ccc;padding:4px;vertical-align:top}'
        'img{max-width:360px;max-height:480px}</style>'
        f'<h1>Semakan skema subjektif ({len(semak)} unit)</h1>'
        '<p>Unit `semak_manusia`: lihat crop. Rekod keputusan: '
        "<code>skema_subjektif.py --keputusan 'unit_id=terima|nota'</code></p>"
        '<table><tr><th>unit</th><th>kertas</th><th>kaedah</th><th>halaman</th>'
        '<th>nota</th><th>crop</th></tr>' + '\n'.join(baris) + '</table>')
    sementara = fp + '.tmp'
    with open(sementara, 'w', encoding='utf-8') as f:
        f.write(html)
    os.replace(sementara, fp)
    print(f'pratonton: {fp} ({len(semak)} unit, {os.path.getsize(fp)//1024} KB)', flush=True)


def simpan_log(rows, cfg):
    fp = laluan(cfg['log'])
    os.makedirs(os.path.dirname(fp), exist_ok=True)
    sementara = fp + f'.tmp-{os.getpid()}'
    with open(sementara, 'w', newline='', encoding='utf-8') as f:
        w = csv.DictWriter(f, fieldnames=LAJUR)
        w.writeheader()
        for r in rows:
            w.writerow({k: r.get(k, '') for k in LAJUR})
    os.replace(sementara, fp)


def catat_keputusan(specs):
    rows = baca_csv(CFG['keputusan_csv'])
    jadual = {r['unit_id']: r.get('kertas', '') for r in
              [row for row in baca_csv(CFG['unit_csv']) if row.get('jenis') == 'subjektif']}
    log = {r['unit_id']: r for r in baca_csv(CFG['log'])}
    cache = {}
    for spec in specs:
        bagian = spec.split('|', 1)
        kiri = bagian[0]
        nota = bagian[1] if len(bagian) > 1 else ''
        if '=' not in kiri:
            raise SystemExit(f'format --keputusan salah: {spec!r} (unit_id=terima|tolak[|nota])')
        uid, kep = kiri.split('=', 1)
        if uid not in jadual:
            raise SystemExit(f'unit_id tiada dalam {CFG["unit_csv"]}: {uid}')
        if kep not in ('terima', 'tolak'):
            raise SystemExit(f'keputusan mesti terima/tolak: {kep!r}')
        kertas = jadual[uid]
        no = int(uid.rsplit('#', 1)[-1])
        sauh = {}
        if kertas not in cache:
            try:
                nama = kertas.split('/', 1)[1]
                auto = pasangan_untuk([])
                skema = auto.get(nama, '')
                pdf = cari_pdf_skema(indeks_skema(), kertas.split('/', 1)[0], skema) if skema else None
                h = cari_penanda(pdf, CFG, no) if pdf else {'anchor': {}}
                cache[kertas] = h.get('anchor', {})
            except Exception:
                cache[kertas] = {}
        a = cache[kertas].get(no)
        if a:
            sauh = {'sauh_hal': a['hal'], 'sauh_y': f'{a["yr"]:.4f}',
                    'sauh_teks': a.get('teks', '')}
        lr = log.get(uid, {})
        rows = [r for r in rows if r['unit_id'] != uid]
        rows.append({'masa': datetime.datetime.now().strftime('%Y-%m-%d %H:%M:%S'),
                     'unit_id': uid, 'kertas': kertas, 'keputusan': kep,
                     'nota': nota,
                     'halaman': lr.get('halaman', ''),
                     'kaedah': lr.get('kaedah', ''),
                     'keluar': lr.get('keluar', ''),
                     **sauh})
    fp = laluan(CFG['keputusan_csv'])
    os.makedirs(os.path.dirname(fp), exist_ok=True)
    with open(fp, 'w', newline='', encoding='utf-8') as f:
        w = csv.DictWriter(f, fieldnames=LAJUR_KEPUTUSAN)
        w.writeheader()
        for r in rows:
            w.writerow({k: r.get(k, '') for k in LAJUR_KEPUTUSAN})
    print(f'keputusan: {len(rows)} baris -> {fp}', flush=True)


def _kerja_pekerja(args):
    rows, pasangan, indeks, cfg = args
    return proses_kertas(rows, pasangan, indeks, cfg)


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--semua', action='store_true')
    ap.add_argument('--kertas', default='')
    ap.add_argument('--unit', action='append', default=[])
    ap.add_argument('--had', type=int, default=0)
    ap.add_argument('--paksa', action='store_true')
    ap.add_argument('--keputusan', action='append', default=[])
    for k in CFG:
        ap.add_argument('--' + k.replace('_', '-'), dest='cfg_' + k)
    args = ap.parse_args()
    if args.keputusan:
        catat_keputusan(args.keputusan)
        return
    for k in CFG:
        v = getattr(args, 'cfg_' + k)
        if v is not None:
            CFG[k] = type(CFG[k])(v)
    if (not 0 < CFG['lajur_kiri'] <= 1 or not 0 <= CFG['pinggir_atas'] < 0.2 or
            not 0.01 <= CFG['pinggir_bawah'] < 0.5 or CFG['pad'] < 0 or
            CFG['skala_crop'] < 200 or CFG['skala_ocr'] < 200 or
            not 1 <= CFG['kualiti'] <= 100 or CFG['had_semakan'] < 0 or
            not 1 <= CFG['pekerja'] <= 4 or args.had < 0):
        ap.error('semak nilai CFG dan --had')
    print('SKEMA CFG:', {k: CFG[k] for k in sorted(CFG)
                         if k not in ('pasangan_csv',)}, flush=True)

    semua_rows = [r for r in baca_csv(CFG['unit_csv']) if r.get('jenis') == 'subjektif']
    rows = list(semua_rows)
    if args.unit:
        pilih = set(args.unit)
        rows = [r for r in rows if r['unit_id'] in pilih]
    elif args.kertas:
        rows = [r for r in rows if args.kertas in r['kertas']]
    elif not args.semua:
        raise SystemExit('pilih --unit, --kertas atau --semua')
    if args.had:
        rows = rows[:args.had]

    kumpulan = {}
    for r in rows:
        kumpulan.setdefault(r['kertas'], []).append(r)
    pasangan, indeks = pasangan_untuk(rows), indeks_skema()
    tugas = [(sorted(krows, key=lambda r: int(r['unit_id'].rsplit('#', 1)[-1])),
              pasangan, indeks, CFG) for _, krows in sorted(kumpulan.items())]
    hasil, penuh = [], []
    if tugas:
        with ProcessPoolExecutor(max_workers=CFG['pekerja']) as ex:
            for i, (baru, calon) in enumerate(ex.map(_kerja_pekerja, tugas), 1):
                hasil.extend(baru)
                penuh.extend(calon)
                ok = sum(b['status'] == 'ok' for b in baru)
                print(f'[{i}/{len(tugas)}] {baru[0]["kertas"]}: {ok}/{len(baru)} crop'
                      f' (semak={sum(b["status"] == "semak_manusia" for b in baru)})',
                      flush=True)

    penuh.sort(key=lambda p: (p['kertas'], int(p['unit_id'].rsplit('#', 1)[-1])))
    hasil_map = {b['unit_id']: b for b in hasil}
    for p in penuh:
        b = hasil_map[p['unit_id']]
        if CFG['had_semakan'] == 0 or sum(
                1 for x in hasil if x.get('kaedah') == 'halaman_penuh') < CFG['had_semakan']:
            hasil_map[p['unit_id']] = crop_halaman_penuh(p, CFG)
        else:
            b['nota'] = p['nota'] + '_had_semakan'

    hasil = [hasil_map[r['unit_id']] for r in rows]
    if args.semua and not args.paksa:
        # larian penuh: buang baris log lama yang unit_id tidak lagi wujud
        sah = {r['unit_id'] for r in semua_rows}
        lama = [r for r in baca_csv(CFG['log']) if r['unit_id'] in sah]
        diganti = {b['unit_id'] for b in hasil}
        semua_out = [r for r in lama if r['unit_id'] not in diganti]
        semua_out.extend(hasil)
        urut = {r['unit_id']: i for i, r in enumerate(semua_rows)}
        semua_out.sort(key=lambda r: urut.get(r['unit_id'], 1 << 30))
        simpan_log(semua_out, CFG)
        log_out = semua_out
    else:
        metrik.tambah_log(CFG['log'], hasil, LAJUR, kunci='unit_id')
        log_out = baca_csv(CFG['log'])

    for b in hasil:
        if b['status'] == 'gagal':
            print('GAGAL', b['unit_id'], b['nota'], flush=True)
    print('siap:', len(hasil), 'unit | status:',
          {s: sum(1 for b in hasil if b['status'] == s)
           for s in ('ok', 'semak_manusia', 'gagal')},
          '| kaedah:', {k: sum(1 for b in hasil if b['kaedah'] == k)
                        for k in ('crop', 'halaman_penuh', 'tiada')},
          '->', CFG['log'], flush=True)
    tulis_pratonton(log_out, CFG)


if __name__ == '__main__':
    main()
