#!/usr/bin/env python3
"""L2 — pembersihan imej ikut tindakan L1 (deterministik, tiada model).

    python3 alat/umum/l2_bersih.py --sampel
    python3 alat/umum/l2_bersih.py --fail edu/1749-paper-1/p09.jpg
    python3 alat/umum/l2_bersih.py --semua

Langkah (ikut susunan): trim (potong tepi kosong) -> deskew -> buang merah ->
buang watermark/promo (kotak dari OCR TSV) -> ratakan latar + putih.
Imej asal TIDAK diubah; hasil ke kerja/umum/bersih/<rel>.
"""
import argparse
import csv
import os
import re
import shutil
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.dirname(HERE))

import metrik

# --- CFG: satu tempat, override ikut CLI > env > default -------------------
CFG = {
    'imej_dir': os.environ.get('IMEJ_DIR', 'bank/imej'),
    'l1_csv': os.environ.get('L2_L1_CSV', 'kerja/umum/l1.csv'),
    'keluar': os.environ.get('L2_KELUAR', 'kerja/umum/bersih'),
    'log': os.environ.get('L2_LOG', 'kerja/umum/l2.csv'),
    'kualiti': int(os.environ.get('L2_KUALITI', '85')),
    'rad_skala': float(os.environ.get('L2_RAD_SKALA', '0.011')),
    'blur': int(os.environ.get('L2_BLUR', '10')),
    'deskew': os.environ.get('L2_DESKEW', '40%'),
    'deskew_min': float(os.environ.get('L2_DESKEW_MIN', '0.3')),
    'deskew_beza': float(os.environ.get('L2_DESKEW_BEZA', '1.0')),
    'putar_osd_min': float(os.environ.get('L2_PUTAR_OSD_MIN', '8')),
    'putar_ocr_beza': float(os.environ.get('L2_PUTAR_OCR_BEZA', '0.05')),
    'fuzz_trim': os.environ.get('L2_FUZZ_TRIM', '5%'),
    'pad_trim': int(os.environ.get('L2_PAD_TRIM', '16')),
    'min_trim': float(os.environ.get('L2_MIN_TRIM', '0.35')),
    'pad_wm': int(os.environ.get('L2_PAD_WM', '10')),
    'wm_ybawah': float(os.environ.get('L2_WM_YBAWAH', '0.75')),
    'sebelah_band': float(os.environ.get('L2_SEBELAH_BAND', '0.72')),
    'sebelah_psm': int(os.environ.get('L2_SEBELAH_PSM', '3')),
    'sebelah_psm_fb': int(os.environ.get('L2_SEBELAH_PSM_FB', '6')),
    'sebelah_fb_x0': float(os.environ.get('L2_SEBELAH_FB_X0', '0.45')),
    'sebelah_fb_y0': float(os.environ.get('L2_SEBELAH_FB_Y0', '0.76')),
    'sebelah_fb_y1': float(os.environ.get('L2_SEBELAH_FB_Y1', '0.97')),
    'sebelah_fb_skala': int(os.environ.get('L2_SEBELAH_FB_SKALA', '2')),
    'sebelah_fb_border': int(os.environ.get('L2_SEBELAH_FB_BORDER', '12')),
    'sebelah_fb_stretch': os.environ.get('L2_SEBELAH_FB_STRETCH', '1%x1%'),
    'sebelah_pad_x': int(os.environ.get('L2_SEBELAH_PAD_X', '2')),
    'sebelah_pad_y': int(os.environ.get('L2_SEBELAH_PAD_Y', '1')),
    'sebelah_ink': int(os.environ.get('L2_SEBELAH_INK', '200')),
    'sebelah_kontras': int(os.environ.get('L2_SEBELAH_KONTRAS', '45')),
    'sebelah_proj_ratio': float(os.environ.get('L2_SEBELAH_PROJ_RATIO', '0.25')),
    'sebelah_h_maks': float(os.environ.get('L2_SEBELAH_H_MAKS', '0.035')),
    'sebelah_w_maks': float(os.environ.get('L2_SEBELAH_W_MAKS', '0.35')),
    'sebelah_w_kluster': float(os.environ.get('L2_SEBELAH_W_KLUSTER', '0.45')),
    'merah_ambang': float(os.environ.get('L2_MERAH_AMBANG', '0.10')),
    'kata_wm': tuple(x.strip().lower() for x in os.environ.get(
        'L2_KATA_WM', 'camscanner,cam scanner').split(',') if x.strip()),
    'kata_promo': tuple(x.strip().lower() for x in os.environ.get(
        'L2_KATA_PROMO',
        'spmpaper,t.me,wa.me,whatsapp,telegram,facebook,fb.com,youtube,'
        'http://,https://,www.,join,study group,follow,subscribe'
    ).split(',') if x.strip()),
    'kata_promo_kuat': tuple(x.strip().lower() for x in os.environ.get(
        'L2_KATA_PROMO_KUAT',
        'spmpaper,t.me,wa.me,whatsapp,telegram,facebook,fb.com,youtube,'
        'http://,https://,www.'
    ).split(',') if x.strip()),
}
LAJUR = ['fail', 'langkah', 'ok', 'lebar', 'tinggi', 'nota']


def magick(*args):
    r = subprocess.run(['magick', *args], capture_output=True, text=True)
    if r.returncode != 0:
        raise RuntimeError((r.stderr or '').strip()[-200:])
    return r.stdout.strip()


def tsv_boxes(laluan, psm=11):
    env = dict(os.environ, OMP_THREAD_LIMIT='1')
    r = subprocess.run(['tesseract', laluan, '-', '--psm', str(psm), 'tsv'],
                       capture_output=True, text=True, env=env)
    out = []
    for baris in r.stdout.splitlines()[1:]:
        p = baris.split('\t')
        if len(p) < 12:
            continue
        try:
            out.append({'x': int(p[6]), 'y': int(p[7]), 'w': int(p[8]),
                        'h': int(p[9]), 'conf': float(p[10]),
                        'teks': p[11].strip()})
        except ValueError:
            continue
    return out


def osd_putar(laluan):
    """(sudut pembetulan, keyakinan) daripada Tesseract OSD; 0 jika tidak sah."""
    env = dict(os.environ, OMP_THREAD_LIMIT='1')
    r = subprocess.run(['tesseract', laluan, 'stdout', '--psm', '0'],
                       capture_output=True, text=True, env=env)
    teks = (r.stdout or '') + '\n' + (r.stderr or '')
    sudut = re.search(r'^Rotate:\s*(\d+)', teks, re.M)
    yakin = re.search(r'^Orientation confidence:\s*([\d.]+)', teks, re.M)
    if not (sudut and yakin):
        return 0, 0.0
    deg = int(sudut.group(1))
    return (deg if deg in (90, 180, 270) else 0), float(yakin.group(1))


def skor_ocr(laluan):
    """Jumlah keyakinan dan bilangan kata (>=2 aksara) untuk gerbang putaran.

    Token satu aksara dan simbol ialah bunyi OCR biasa pada teks menegak;
    mengiranya membesarkan skor halaman belum diputar.
    """
    toks = [b for b in tsv_boxes(laluan, psm=6)
            if b['teks'] and b['conf'] >= 0
            and len(b['teks']) >= 2 and any(c.isalpha() for c in b['teks'])]
    return sum(b['conf'] for b in toks), len(toks)


def _pad_match(teks, senarai):
    t = re.sub(r'[^a-z0-9:/._ ]', '', teks.lower())
    return any(k and k in t for k in senarai)


# --- carian '[Lihat halaman sebelah]' --------------------------------------
KATA_JAGA = (
    'sulit', 'hak', 'cipta', '1449', '1492', 'modul', 'percuba',
    'matematik', 'matema', 'camscanner', 'spm', 'mpsm', 'bpsbp',
    'cawangan', 'pendidikan', 'kertas', 'lembaga', 'pejabat',
    'negeri', 'selangor', 'kelantan', 'johor', 'perlis', 'mara')


def _norm_kata(teks):
    return re.sub(r'[^a-z]', '', teks.lower())


def _fuzzy(t, k):
    if t == k:
        return True
    had = 1 if len(k) <= 5 else 2
    if not t or abs(len(t) - len(k)) > had:
        return False
    dp = list(range(len(k) + 1))
    for i, ca in enumerate(t, 1):
        baru = [i]
        for j, cb in enumerate(k, 1):
            baru.append(min(dp[j] + 1, baru[j - 1] + 1,
                            dp[j - 1] + (ca != cb)))
        dp = baru
    return dp[-1] <= had


def _kategori(teks):
    t = _norm_kata(teks)
    if len(t) < 3:
        return set()
    kat = set()
    for k in ('lihat', 'halaman', 'sebelah'):
        if _fuzzy(t, k):
            kat.add(k)
    return kat


def _jaga(teks):
    t = _norm_kata(teks)
    return any(k in t for k in KATA_JAGA)


def _kategori_gugus(bs, gabung):
    kat = set()
    for b in bs:
        kat |= _kategori(b['teks'])
    if gabung:
        potong = []
        pos = 0
        for b in bs:
            n = _norm_kata(b['teks'])
            if not n:
                continue
            potong.append((pos, pos + len(n), n))
            pos += len(n)
        teks = ''.join(x[2] for x in potong)
        for k in ('lihat', 'halaman', 'sebelah'):
            if k in kat:
                continue
            had = 1 if len(k) <= 5 else 2
            jumpa = False
            for n in range(max(1, len(k) - had), len(k) + had + 1):
                for i in range(0, max(0, len(teks) - n + 1)):
                    sub = teks[i:i + n]
                    if abs(len(sub) - len(k)) > had or not _fuzzy(sub, k):
                        continue
                    kena = [p for p in potong if p[0] < i + n and p[1] > i]
                    sah = (len(kena) == 1 and
                           len(kena[0][2]) >= 2 * len(k))
                    if len(kena) >= 2 and (kena[0][1] - i) >= 2 and \
                            (i + n - kena[-1][0]) >= 2:
                        sah = True
                    if sah:
                        kat.add(k)
                        jumpa = True
                        break
                if jumpa:
                    break
    return kat


def _kluster_sebelah(toks, w, h, gabung):
    hm = max(12, CFG['sebelah_h_maks'] * h)
    wm = CFG['sebelah_w_maks'] * w
    calon = [b for b in toks
             if b['teks'] and 0 < b['h'] <= hm and 0 < b['w'] <= wm
             and b['y'] / max(1, h) >= CFG['sebelah_band']
             and not _jaga(b['teks'])]
    n = len(calon)
    induk = list(range(n))

    def cari(i):
        while induk[i] != i:
            induk[i] = induk[induk[i]]
            i = induk[i]
        return i

    for i in range(n):
        a = calon[i]
        for j in range(i + 1, n):
            b = calon[j]
            ay = a['y'] + a['h'] / 2
            by = b['y'] + b['h'] / 2
            if abs(ay - by) > max(8, 0.55 * max(a['h'], b['h'])):
                continue
            gap = max(b['x'] - (a['x'] + a['w']),
                      a['x'] - (b['x'] + b['w']))
            if gap > max(14, 1.2 * max(a['h'], b['h'])):
                continue
            ra, rb = cari(i), cari(j)
            if ra != rb:
                induk[rb] = ra
    gugus = {}
    for i in range(n):
        gugus.setdefault(cari(i), []).append(calon[i])
    hasil = []
    for bs in gugus.values():
        x0 = min(b['x'] for b in bs)
        x1 = max(b['x'] + b['w'] for b in bs)
        if x1 - x0 > CFG['sebelah_w_kluster'] * w:
            continue
        kat = _kategori_gugus(bs, gabung)
        if len(kat & {'lihat', 'halaman', 'sebelah'}) >= 2:
            hasil.append((x0, min(b['y'] for b in bs), x1,
                          max(b['y'] + b['h'] for b in bs)))
    return hasil


def _tokens_crop(laluan, w, h, psm):
    xa = int(w * CFG['sebelah_fb_x0'])
    ya = int(h * CFG['sebelah_fb_y0'])
    yb = int(h * CFG['sebelah_fb_y1'])
    skala = CFG['sebelah_fb_skala']
    border = CFG['sebelah_fb_border']
    if xa >= w or yb <= ya:
        return []
    fd, tmp = tempfile.mkstemp(suffix='.png')
    os.close(fd)
    try:
        magick(laluan, '-crop', f'{w - xa}x{yb - ya}+{xa}+{ya}', '+repage',
               '-colorspace', 'gray', '-contrast-stretch', CFG['sebelah_fb_stretch'],
               '-resize', f'{skala * 100}%', '-bordercolor', 'white',
               '-border', str(border), '-quality', '100', tmp)
        toks = tsv_boxes(tmp, psm)
    finally:
        try:
            os.unlink(tmp)
        except OSError:
            pass
    hasil = []
    for b in toks:
        hasil.append({
            'x': int(round(xa + max(0, b['x'] - border) / skala)),
            'y': int(round(ya + max(0, b['y'] - border) / skala)),
            'w': int(round(b['w'] / skala)),
            'h': int(round(b['h'] / skala)),
            'teks': b['teks']})
    return hasil


def _pgm_bbox(laluan, xa, ya, cw, ch):
    raw = subprocess.run(
        ['magick', laluan, '-crop', f'{cw}x{ch}+{xa}+{ya}', '+repage',
         '-colorspace', 'gray', '-depth', '8', 'pgm:-'],
        capture_output=True).stdout
    if not raw.startswith(b'P5'):
        return None
    idx = 0
    medan = []
    while len(medan) < 4 and idx < len(raw):
        hujung = raw.find(b'\n', idx)
        if hujung < 0:
            return None
        baris = raw[idx:hujung]
        idx = hujung + 1
        if baris.startswith(b'#'):
            continue
        medan.extend(baris.split())
    if len(medan) < 4:
        return None
    try:
        ww, hh, maxv = int(medan[1]), int(medan[2]), int(medan[3])
    except ValueError:
        return None
    data = raw[idx:]
    if ww != cw or hh != ch or maxv <= 0 or len(data) < ww * hh:
        return None
    susun = sorted(data[:ww * hh])
    latar = susun[len(susun) // 2]
    ambang = min(CFG['sebelah_ink'], max(1, latar - CFG['sebelah_kontras']))
    kira_baris = []
    for y in range(hh):
        baris = data[y * ww:(y + 1) * ww]
        kira_baris.append(sum(1 for v in baris if v < ambang))
    bands = []
    i = 0
    while i < hh:
        if kira_baris[i] < 2:
            i += 1
            continue
        j = i
        while j + 1 < hh and kira_baris[j + 1] >= 2:
            j += 1
        bands.append((i, j))
        i = j + 1
    return bands, data, ww, hh, ambang


def _sulit_like(teks):
    t = _norm_kata(teks)
    if len(t) < 3 or len(t) > 8:
        return False
    if 'sul' in t or t.startswith('suu'):
        return True
    return abs(len(t) - 5) <= 1 and _fuzzy(t, 'sulit')


def _kotak_ink(laluan, kotak, w, h, lindung=()):
    x0, y0, x1, y1 = kotak
    m = 16
    mx = 64
    xa, ya = max(0, x0 - mx), max(0, y0 - m)
    xb, yb = min(w - 1, x1 + mx), min(h - 1, y1 + m)
    cw, ch = xb - xa + 1, yb - ya + 1
    px, py = CFG['sebelah_pad_x'], CFG['sebelah_pad_y']
    if cw <= 0 or ch <= 0:
        return (max(0, x0 - px), y0, min(w - 1, x1 + px), y1)
    g = _pgm_bbox(laluan, xa, ya, cw, ch)
    if not g or not g[0]:
        return (max(0, x0 - px), y0, min(w - 1, x1 + px), y1)
    bands, data, ww, hh, ambang_ink = g

    # Lajur garis menegak (bingkai/tepi/shadow) menembusi semua baris; buang
    # dari kiraan supaya tidak menyambung baris atau melebarkan kotak.
    garis = set()
    for x in range(ww):
        n = sum(1 for y in range(hh) if data[y * ww + x] < ambang_ink)
        if n >= 0.65 * hh:
            garis.add(x)
    kol_sah = [x for x in range(ww) if x not in garis] or list(range(ww))

    # Jalur y teras: julat baris berprojeksi kuat yang bertindih kotak OCR.
    kira = [sum(1 for x in kol_sah if data[y * ww + x] < ambang_ink)
            for y in range(hh)]
    if max(kira) <= 0:
        return (max(0, x0 - px), y0, min(w - 1, x1 + px), y1)
    ambang = max(3, CFG['sebelah_proj_ratio'] * max(kira))
    calon = []
    i = 0
    while i < hh:
        if kira[i] < ambang:
            i += 1
            continue
        j = i
        while j + 1 < hh and kira[j + 1] >= ambang:
            j += 1
        calon.append((i, j, sum(kira[i:j + 1])))
        i = j + 1
    if calon:
        kena = [k for k in range(len(calon))
                if ya + calon[k][1] >= y0 and ya + calon[k][0] <= y1]
        if not kena:
            kena = list(range(len(calon)))
        idx = max(kena, key=lambda k: calon[k][2])
        b0, b1, _ = calon[idx]
    else:
        b0, b1 = max(0, y0 - ya), min(hh - 1, y1 - ya)

    # Julat x: segmen lajur berdakwat dalam jalur teras, sela perkataan
    # dibenarkan tetapi putus pada jurang besar; 'Lihat' yang tercicir OCR
    # masuk kerana mx=64, tanpa menyentuh elemen baris lain.
    gap_maks = max(8, int(round(1.5 * (b1 - b0 + 1))))
    kol = [x for x in kol_sah
           if any(data[y * ww + x] < ambang_ink
                  for y in range(b0, b1 + 1))]
    runs = []
    for x in kol:
        if runs and x - runs[-1][1] <= gap_maks:
            runs[-1][1] = x
        else:
            runs.append([x, x])
    cx0, cx1 = x0 - xa, x1 - xa
    kena_r = [r for r in runs if r[0] <= cx1 and r[1] >= cx0]
    if kena_r:
        c0 = min(r[0] for r in kena_r)
        c1 = max(r[1] for r in kena_r)
    else:
        c0, c1 = max(0, cx0), min(ww - 1, cx1)

    # Had baris: jangan masuk kotak dilindungi (SULIT/kod/hak cipta/teks
    # jiran) yang bertindih julat x. Koordinat hanyalah relatif crop.
    gx0, gx1 = xa + c0 - px, xa + c1 + px
    had_atas, had_bawah = 0, hh - 1
    for (lx0, ly0, lx1, ly1) in lindung:
        if gx1 < lx0 or gx0 > lx1:
            continue
        r0, r1 = ly0 - ya, ly1 - ya
        if r0 > b0:
            had_bawah = min(had_bawah, r0 - 1)
        elif r1 < b1:
            had_atas = max(had_atas, r1 + 1)
    top = max(b0, had_atas)
    bot = min(b1, had_bawah)
    if top > bot:
        return (max(0, x0 - px), y0, min(w - 1, x1 + px), y1)

    # Kembangkan baris ikut dakwat sebenar dalam julat x itu sahaja, supaya
    # ascender/descender/bracket penuh masuk tanpa menyambung baris jiran.
    kol_x = [x for x in range(c0, c1 + 1) if x not in garis]

    def _kira_baris(y):
        base = y * ww
        return sum(1 for x in kol_x if data[base + x] < ambang_ink)

    # Naik/turun maksimum 4 baris dari jalur teras, dan hanya melalui baris
    # jarang (sisa bracket/ascender/descender) - baris padat ialah baris lain.
    had_jarang = min(ambang, 0.15 * ww)

    def _ada(y):
        n = _kira_baris(y)
        return 2 <= n <= had_jarang

    for _ in range(4):
        if top - 1 >= had_atas and _ada(top - 1):
            top -= 1
        else:
            break
    for _ in range(4):
        if bot + 1 <= had_bawah and _ada(bot + 1):
            bot += 1
        else:
            break

    nx0 = max(0, xa + c0 - px)
    nx1 = min(w - 1, xa + c1 + px)
    ny0 = max(ya + had_atas, ya + top - (py if top == 0 or _kira_baris(top - 1) <= 4 else 0))
    ny1 = min(ya + had_bawah, ya + bot + (py if bot == hh - 1 or _kira_baris(bot + 1) <= 4 else 0))

    # Penapis akhir: jangan sentuh teks dilindungi.
    for (lx0, ly0, lx1, ly1) in lindung:
        if nx0 <= lx1 and nx1 >= lx0 and ny0 <= ly1 and ny1 >= ly0:
            kyc = (y0 + y1) / 2.0
            kxc = (x0 + x1) / 2.0
            if ly0 >= kyc:
                ny1 = min(ny1, ly0 - 1)
            elif ly1 <= kyc:
                ny0 = max(ny0, ly1 + 1)
            elif lx0 >= kxc:
                nx1 = min(nx1, lx0 - 1)
            elif lx1 <= kxc:
                nx0 = max(nx0, lx1 + 1)
    if nx0 > nx1 or ny0 > ny1:
        return (max(0, x0 - px), y0, min(w - 1, x1 + px), y1)
    return (nx0, ny0, nx1, ny1)

def cari_sebelah(laluan, w, h):
    cache = {}

    def toks_penuh(psm):
        if psm not in cache:
            cache[psm] = tsv_boxes(laluan, psm)
        return cache[psm]

    cuba = [
        ('penuh', CFG['sebelah_psm'], False),
        ('penuh', CFG['sebelah_psm'], True),
        ('penuh', CFG['sebelah_psm_fb'], True),
        ('crop', CFG['sebelah_psm_fb'], True),
        ('crop', 11, True),
    ]
    for jenis, psm, gabung in cuba:
        toks = toks_penuh(psm) if jenis == 'penuh' else _tokens_crop(laluan, w, h, psm)
        kluster = _kluster_sebelah(toks, w, h, gabung)
        lindung = [(b['x'], b['y'], b['x'] + b['w'], b['y'] + b['h'])
                   for b in toks if b['teks'] and
                   (_jaga(b['teks']) or _sulit_like(b['teks']))]
        hasil = [_kotak_ink(laluan, g, w, h, lindung) for g in kluster]
        if hasil:
            return hasil
    return []


def kotak_watermark(laluan, w, h, jenis):
    """Cari kotak untuk ditutup putih ikut jenis (camscanner / promo)."""
    kotak, nota = [], []
    boxes = tsv_boxes(laluan) if jenis & {'camscanner', 'promo'} else []
    if 'camscanner' in jenis:
        # Frasa "Powered by [logo] CamScanner" terpecah kepada beberapa token
        # satu baris; guguskan token jiran supaya keseluruhan watermark ditutup.
        for b in boxes:
            if not _pad_match(b['teks'].lower(), CFG['kata_wm']):
                continue
            p = CFG['pad_wm']
            cy = b['y'] + b['h'] / 2
            kump = [b]
            berubah = True
            while berubah:
                berubah = False
                for c in boxes:
                    if c in kump or not c['teks']:
                        continue
                    ccy = c['y'] + c['h'] / 2
                    if abs(ccy - cy) > max(b['h'], c['h']):
                        continue
                    kiri = min(k['x'] for k in kump)
                    kanan = max(k['x'] + k['w'] for k in kump)
                    jurang = max(c['h'], b['h']) * 2
                    if (c['x'] + c['w'] >= kiri - jurang
                            and c['x'] <= kanan + jurang):
                        kump.append(c)
                        berubah = True
            kotak.append((min(k['x'] for k in kump) - p,
                          min(k['y'] for k in kump) - p,
                          max(k['x'] + k['w'] for k in kump) + p,
                          max(k['y'] + k['h'] for k in kump) + p))
            nota.append('camscanner')
    # promo: guguskan kotak promo dalam jalur y yang sama
    promo = []
    if 'promo' in jenis:
        for b in boxes:
            t = b['teks'].lower()
            kuat = _pad_match(t, CFG['kata_promo_kuat'])
            lemah = _pad_match(t, CFG['kata_promo'])
            if kuat or (lemah and b['y'] / max(1, h) >= CFG['wm_ybawah']):
                promo.append(b)
    if promo:
        y0 = max(0, min(b['y'] for b in promo) - CFG['pad_wm'])
        y1 = min(h, max(b['y'] + b['h'] for b in promo) + CFG['pad_wm'])
        x0 = max(0, min(b['x'] for b in promo) - CFG['pad_wm'])
        # hujung kanan = dakwat paling kanan dalam jalur (termasuk QR)
        band = magick(laluan, '-crop', f'{w}x{y1 - y0}+0+{y0}', '+repage',
                      '-fuzz', '8%', '-trim', '-format', '%X %W', 'info:')
        try:
            bx, bw = (int(x) for x in band.split())
            x1 = min(w, bx + bw + CFG['pad_wm'])
        except ValueError:
            x1 = min(w, max(b['x'] + b['w'] for b in promo) + CFG['pad_wm'])
        x1 = max(x1, max(b['x'] + b['w'] for b in promo) + CFG['pad_wm'])
        kotak.append((x0, y0, x1, y1))
        nota.append('promo')
    if 'sebelah' in jenis:
        for box in cari_sebelah(laluan, w, h):
            kotak.append(box)
            nota.append('sebelah')
    return kotak, nota


def langkah_l1(rel, l1_csv):
    """Baca tindakan L1 untuk fail ini (fallback: teka dari metrik)."""
    p = os.path.join(metrik.AKAR, l1_csv)
    if os.path.exists(p):
        with open(p, newline='', encoding='utf-8') as f:
            for r in csv.DictReader(f):
                if r['fail'] == rel:
                    return [x for x in r['tindakan'].split(',') if x and x != 'biar']
    return []


def peta_tindakan(tindakan):
    langkah = set()
    for t in tindakan:
        if t == 'potong_tepi':
            langkah.add('trim')
        elif t == 'deskew':
            langkah.add('deskew')
        elif t == 'putar':
            langkah.add('putar')
        elif t == 'buang_merah':
            langkah.add('merah')
        elif t == 'buang_camscanner':
            langkah.add('camscanner')
        elif t == 'buang_promo':
            langkah.add('promo')
        elif t == 'buang_sebelah':
            langkah.add('sebelah')
        elif t == 'ratakan_latar':
            langkah.add('rata')
    return langkah


def bersih_satu(rel, langkah):
    asal = os.path.join(metrik.AKAR, CFG['imej_dir'], rel)
    keluar = os.path.join(metrik.AKAR, CFG['keluar'], rel)
    os.makedirs(os.path.dirname(keluar), exist_ok=True)
    dim = magick(asal, '-format', '%w %h', 'info:').split()
    w, h = int(dim[0]), int(dim[1])
    dilaksana = []
    nota = []
    tmpdir = os.path.join('/tmp/opencode', 'l2-' + str(os.getpid()))
    os.makedirs(tmpdir, exist_ok=True)
    semasa = asal

    if 'trim' in langkah:
        try:
            tb = magick(semasa, '+repage', '-fuzz', CFG['fuzz_trim'], '-trim',
                        '-format', '%w %h %X %Y', 'info:').split()
            tw, th, tx, ty = (int(v) for v in tb)
            if tw * th >= CFG['min_trim'] * w * h and (tw < w or th < h):
                p = CFG['pad_trim']
                nx0, ny0 = max(0, tx - p), max(0, ty - p)
                nx1, ny1 = min(w, tx + tw + p), min(h, ty + th + p)
                nxt = os.path.join(tmpdir, 'trim.jpg')
                magick(semasa, '+repage', '-crop', f'{nx1 - nx0}x{ny1 - ny0}+{nx0}+{ny0}',
                       '+repage', '-quality', '100', nxt)
                semasa = nxt
                w, h = nx1 - nx0, ny1 - ny0
                dilaksana.append(f'trim:{tw}x{th}+{tx}+{ty}')
        except Exception as e:
            dilaksana.append(f'trim_gagal:{e}')

    if 'deskew' in langkah:
        def _sudut(p):
            s = magick(p, '-resize', '50%', '-background', 'white',
                       '-deskew', CFG['deskew'], '-format', '%[deskew:angle]', 'info:')
            try:
                return abs(float(s))
            except ValueError:
                return 0.0
        sa = _sudut(semasa)
        sa0 = _sudut(asal)
        stabil = abs(sa - sa0) <= CFG['deskew_beza']
        if sa > CFG['deskew_min'] and stabil:
            nxt = os.path.join(tmpdir, 'deskew.jpg')
            magick(semasa, '-background', 'white', '-deskew', CFG['deskew'],
                   '-quality', '100', nxt)
            # sahkan sudut baki mengecil; halaman kosong/berselerak boleh membesar
            sa_baru = _sudut(nxt)
            if sa_baru < sa:
                semasa = nxt
                dilaksana.append(f'deskew:{sa:.2f}')
                dim = magick(semasa, '-format', '%w %h', 'info:').split()
                w, h = int(dim[0]), int(dim[1])
            else:
                nota.append(f'deskew_dilangkau:{sa:.2f}->{sa_baru:.2f}')

    if 'putar' in langkah:
        deg, yakin = osd_putar(semasa)
        if deg and yakin >= CFG['putar_osd_min']:
            nxt = os.path.join(tmpdir, 'putar.jpg')
            magick(semasa, '-rotate', str(deg), '-quality', '100', nxt)
            skor_lama, kata_lama = skor_ocr(semasa)
            skor_baru, kata_baru = skor_ocr(nxt)
            cukup_skor = skor_baru > skor_lama * (1 + CFG['putar_ocr_beza'])
            if cukup_skor and kata_baru >= kata_lama:
                semasa = nxt
                dilaksana.append(
                    f'putar:{deg};osd:{yakin:.1f};ocr:{skor_lama:.1f}->{skor_baru:.1f}')
                dim = magick(semasa, '-format', '%w %h', 'info:').split()
                w, h = int(dim[0]), int(dim[1])
            else:
                nota.append(
                    f'putar_dilangkau_ocr:{skor_lama:.1f}/{kata_lama}'
                    f'->{skor_baru:.1f}/{kata_baru}')
        elif deg:
            nota.append(f'putar_dilangkau_osd:{deg};yakin:{yakin:.1f}')
        else:
            nota.append('putar_dilangkau:osd-tiada')

    if 'merah' in langkah:
        nxt = os.path.join(tmpdir, 'merah.jpg')
        t = CFG['merah_ambang']
        magick(semasa, '-channel', 'RGB', '-fx',
               f'(r-g>{t} && r-b>{t}) ? 1 : u', '+channel', '-quality', '100', nxt)
        semasa = nxt
        dilaksana.append('merah')

    # Carian sebelah bebas daripada gerbang L1: OCR lama kerap terlepas frasa
    # (token bergabung), jadi L2 sentiasa cuba cari dan buang bila dijumpai.
    jenis_wm = (langkah & {'camscanner', 'promo'}) | {'sebelah'}
    kotak, nota_wm = kotak_watermark(semasa, w, h, jenis_wm)
    nota.extend(nota_wm)
    guna = [(max(0, x0), max(0, y0), min(w, x1), min(h, y1))
            for (x0, y0, x1, y1) in kotak]
    if guna:
        lukis = []
        for (x0, y0, x1, y1) in guna:
            lukis += ['-draw', f'rectangle {x0},{y0} {x1},{y1}']
        nxt = os.path.join(tmpdir, 'wm.jpg')
        magick(semasa, '-fill', 'white', *lukis, '-quality', '100', nxt)
        semasa = nxt
        wm_nota = sorted(set(nota) & {'camscanner', 'promo'})
        if wm_nota:
            dilaksana.append('wm:' + '+'.join(wm_nota))
        if 'sebelah' in nota:
            dilaksana.append('sebelah')
    if 'sebelah' in langkah and 'sebelah' not in nota:
        nota.append('sebelah_tidak_jumpa')

    if 'rata' in langkah:
        jejari = max(4, round(min(w, h) * CFG['rad_skala']))
        bg = (f'+clone -resize 25% -colorspace gray -morphology Close Disk:{jejari} '
              f'-resize {w}x{h}! -blur 0x{CFG["blur"]}')
        # Bahagi latar sahaja; `level` lama turut memutihkan graf dan teks nipis.
        magick(semasa, '(', *bg.split(), ')', '-compose', 'Divide', '-composite',
               '-quality', str(CFG['kualiti']), keluar)
        dilaksana.append('rata')
        semasa = None

    if semasa is not None:
        if os.path.abspath(semasa) == os.path.abspath(asal):
            shutil.copyfile(asal, keluar)
        else:
            magick(semasa, '-quality', str(CFG['kualiti']), keluar)
    try:
        shutil.rmtree(tmpdir)
    except OSError:
        pass
    return {'fail': rel, 'langkah': ','.join(dilaksana) or 'salin', 'ok': 1,
            'lebar': w, 'tinggi': h, 'nota': ';'.join(nota)}


def pilih(args):
    if args.sampel:
        import contact_sampel
        return [rel for rel, _ in contact_sampel.SAMPEL]
    if args.fail:
        return [x.replace('bank/imej/', '').lstrip('/') for x in args.fail]
    if args.kertas:
        import glob
        hasil = []
        for p in sorted(glob.glob(os.path.join(metrik.AKAR, CFG['imej_dir'], '**', '*.jpg'),
                                  recursive=True)):
            rel = os.path.relpath(p, os.path.join(metrik.AKAR, CFG['imej_dir']))
            if args.kertas in rel:
                hasil.append(rel)
        return hasil
    if args.semua:
        akar = os.path.join(metrik.AKAR, CFG['imej_dir'])
        hasil = []
        for a, _, fs in os.walk(akar):
            for f in sorted(fs):
                if f.lower().endswith(('.jpg', '.jpeg', '.png')):
                    hasil.append(os.path.relpath(os.path.join(a, f), akar))
        hasil.sort()
        return hasil[:args.had] if args.had else hasil
    raise SystemExit('pilih --sampel, --fail, --kertas atau --semua')


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--sampel', action='store_true')
    ap.add_argument('--fail', action='append', default=[])
    ap.add_argument('--kertas', default='')
    ap.add_argument('--semua', action='store_true')
    ap.add_argument('--had', type=int, default=0)
    ap.add_argument('--langkah', default='', help='paksa langkah: trim,deskew,putar,merah,camscanner,promo,rata')
    for k in ('kualiti', 'putar_osd_min', 'putar_ocr_beza',
              'keluar', 'log', 'l1_csv', 'imej_dir'):
        ap.add_argument('--' + k.replace('_', '-'), dest='cfg_' + k, default=None)
    args = ap.parse_args()
    for k in ('kualiti', 'putar_osd_min', 'putar_ocr_beza',
              'keluar', 'log', 'l1_csv', 'imej_dir'):
        v = getattr(args, 'cfg_' + k)
        if v is not None:
            CFG[k] = int(v) if k == 'kualiti' else (
                float(v) if k in ('putar_osd_min', 'putar_ocr_beza') else v)
    if CFG['putar_osd_min'] < 0 or CFG['putar_ocr_beza'] < 0:
        ap.error('--putar-osd-min dan --putar-ocr-beza mesti >= 0')
    print('L2 CFG:', {k: CFG[k] for k in ('imej_dir', 'l1_csv', 'keluar', 'log',
                                          'kualiti', 'putar_osd_min', 'putar_ocr_beza',
                                          'rad_skala', 'blur', 'fuzz_trim', 'merah_ambang')}, flush=True)
    fail = pilih(args)
    paksa = set(x.strip() for x in args.langkah.split(',') if x.strip())
    rows = []
    for i, rel in enumerate(fail, 1):
        langkah = paksa if paksa else peta_tindakan(langkah_l1(rel, CFG['l1_csv']))
        if not langkah:
            langkah = set()
        try:
            r = bersih_satu(rel, langkah)
        except Exception as e:
            r = {'fail': rel, 'langkah': ','.join(sorted(langkah)), 'ok': 0,
                 'lebar': 0, 'tinggi': 0, 'nota': str(e)[-160:]}
        rows.append(r)
        print(f'  [{i}/{len(fail)}] {rel}: {r["langkah"] or "salin"}'
              + (f' GAGAL {r["nota"]}' if not r['ok'] else ''), flush=True)
    k = metrik.kunci_fail(CFG['log'])
    try:
        metrik.simpan_merge(CFG['log'], rows, LAJUR)
    finally:
        k.close()
    print('siap:', CFG['log'], len(rows), 'baris')


if __name__ == '__main__':
    main()
