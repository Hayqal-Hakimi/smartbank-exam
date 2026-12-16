#!/usr/bin/env python3
"""Baca kunci objektif (K1) dari halaman skema → kerja/kunci.csv.

Skema K1 hanya jadual huruf: `1. D  2. C  …  40. B` (satu huruf satu soalan).
Jadual bercetak 4 lajur, jadi OCR teks biasa membaca ikut baris visual dan
mencampur nombor (`1 C1ID2ID31B`) — sebab itu kita guna koordinat TSV dan
susun semula ikut (baris, lajur).

    python3 alat/kunci.py                 # semua skema K1
    python3 alat/kunci.py --kertas 1742   # tapis nama fail
    python3 alat/kunci.py --jumlah 20     # kertas pendek
    python3 alat/kunci.py --semula        # abai cache TSV

Semua nilai boleh diubah: CLI flag > env var (KUNCI_*) > lalai di CFG.
Keluaran:
  kerja/kunci.csv         kertas,skema,halaman,soalan,huruf,kaedah
  kerja/kunci-status.csv  ringkasan per kertas (penuh/separa/gagal + sebab)
"""
import argparse
import collections
import csv
import hashlib
import os
import re
import shutil
import subprocess
import tempfile

import pasang as P

CFG = {
    'skala': int(os.environ.get('KUNCI_SKALA', '4000')),      # px lebar render
    'psm': os.environ.get('KUNCI_PSM', '4'),                  # kolum teks (jadual menegak)
    'conf': float(os.environ.get('KUNCI_CONF', '25')),        # ambang keyakinan OCR
    # Percubaan tambahan bila halaman gagal: skema imbas bertindan pulih pada
    # saiz render lain (hasil sama ada tepat atau kosong — disahkan 39/39 betul
    # pada 1737-paper-1). Hanya dijalankan untuk halaman yang TIDAK capai 40/40.
    'peringkat2': os.environ.get('KUNCI_PERINGKAT2', '6000:4,5000:4'),
    'jumlah': int(os.environ.get('KUNCI_JUMLAH', '40')),      # soalan K1 SPM
    'toleran_baris': float(os.environ.get('KUNCI_TOLERAN', '0.6')),
    'jarak_x': int(os.environ.get('KUNCI_JARAK_X', '400')),   # px nombor→huruf
    'min_huruf': int(os.environ.get('KUNCI_MIN_HURUF', '6')),  # huruf sebaris halaman
    'min_pasangan': int(os.environ.get('KUNCI_MIN_PASANGAN', '20')),
    'maks_calon': int(os.environ.get('KUNCI_MAKS_CALON', '3')),
    'saksi': float(os.environ.get('KUNCI_SAKSI', '0.8')),   # nombor mesti sepadan grid
    # Bacaan grid mesti disahkan: saksi nombor ≥0.8 ATAU dua skala render
    # memberi jadual yang sama. Satu skala tanpa saksi = tolak (jangan teka).
    'undi': os.environ.get('KUNCI_UNDI', '4000:4,6000:4,5000:4'),
    'undi_min': int(os.environ.get('KUNCI_UNDI_MIN', '2')),
    'saksi_min': int(os.environ.get('KUNCI_SAKSI_MIN', '15')),
    'cache': os.environ.get('KUNCI_CACHE', f'{P.KERJA}/tsv'),
    # Pembaca hibrid v6: teks PDF -> OCR psm4 -> psm3 (isi ruang kosong).
    'dpi': int(os.environ.get('KUNCI_DPI', '200')),
    'psm_fill': os.environ.get('KUNCI_PSM_FILL', '3'),
    'setuju_psm': float(os.environ.get('KUNCI_SETUJU_PSM', '0.8')),
    'psm_fallback': os.environ.get('KUNCI_PSM_FALLBACK', '6'),
    'skala_fallback': os.environ.get('KUNCI_SKALA_FALLBACK', '3000,4000,5000'),
    'maks_halaman': int(os.environ.get('KUNCI_MAKS_HALAMAN', '30')),
    'lajur_jadual': int(os.environ.get('KUNCI_LAJUR_JADUAL', '4')),
    'ocr_cache': os.environ.get('KUNCI_OCR_CACHE', f'{P.KERJA}/ocr-v6'),
    # Crop lajur untuk jadual 4 lajur yang gagal dibaca halaman penuh.
    'crop_cache': os.environ.get('KUNCI_CROP_CACHE', f'{P.KERJA}/crop-v6'),
    'crop_psm': os.environ.get('KUNCI_CROP_PSM', '6'),
    'crop_target': int(os.environ.get('KUNCI_CROP_TARGET', '650')),
    'crop_kelompok': float(os.environ.get('KUNCI_CROP_KELOMPOK', '0.03')),
    'crop_min_tok': int(os.environ.get('KUNCI_CROP_MIN_TOK', '3')),
    'crop_x_kiri': float(os.environ.get('KUNCI_CROP_X_KIRI', '0.07')),
    'crop_lebar': os.environ.get('KUNCI_CROP_LEBAR', '0.45,0.50,0.55,0.60,0.65,0.70,0.75,0.80'),
    'crop_utamakan': os.environ.get('KUNCI_CROP_UTAMAKAN', '1') == '1',
    'crop_override_min': int(os.environ.get('KUNCI_CROP_OVERRIDE_MIN', '2')),
    'crop_y_margin': float(os.environ.get('KUNCI_CROP_Y_MARGIN', '0.08')),
    'crop_row_tol': float(os.environ.get('KUNCI_CROP_ROW_TOL', '0.8')),
    'crop_row_gap': float(os.environ.get('KUNCI_CROP_ROW_GAP', '3.0')),
    'crop_min_halaman': int(os.environ.get('KUNCI_CROP_MIN_HALAMAN', '5')),
    'crop_min_pasangan': int(os.environ.get('KUNCI_CROP_MIN_PASANGAN', '20')),
    'betulan': os.environ.get('KUNCI_BETULAN', f'{P.KERJA}/kunci-betulan.csv'),
}
BARIS = ['kertas', 'skema', 'halaman', 'soalan', 'huruf', 'kaedah']
STATUS = ['kertas', 'skema', 'halaman', 'dapat', 'kaedah', 'status', 'sebab']

# Huruf tunggal yang sering disalah-OCR dalam jadual jawapan. Angka sengaja
# TIDAK dipetakan: `4`/`8`/`6`/`0` biasanya nombor soalan, bukan huruf jawapan.
HURUF = {
    'A': 'A', 'a': 'A', '#': 'A',
    'B': 'B', 'b': 'B',
    'C': 'C', 'c': 'C', '€': 'C', '¢': 'C', 'e': 'C', '(': 'C', 'G': 'C',
    'D': 'D', 'd': 'D', 'o': 'D', 'O': 'D', 'Q': 'D', '°': 'D', ')': 'D',
}


def _env_tess():
    return dict(os.environ, OMP_THREAD_LIMIT='1')


def huruf_dari(tok):
    return HURUF.get(tok.strip(' .:,;|[]()_'))


def nombor_dari(tok):
    t = tok.strip(' .:,;|[]()_')
    t = t.replace('I', '1').replace('l', '1').replace('|', '1').replace('O', '0')
    if not re.fullmatch(r'\d{1,2}', t):
        return None
    n = int(t)
    return n if 1 <= n <= CFG['jumlah'] else None


def tsv(pdf, hal, kertas):
    """Token + koordinat halaman skema (cache pada cakera)."""
    os.makedirs(CFG['cache'], exist_ok=True)
    nama = re.sub(r'[^A-Za-z0-9]+', '-',
                  f'{kertas}-p{hal:03d}-s{CFG["skala"]}-m{CFG["psm"]}')
    simpan = f"{CFG['cache']}/{nama}.tsv"
    if os.path.exists(simpan) and os.path.getsize(simpan) > 0:
        return open(simpan, encoding='utf-8', errors='ignore').read()

    tmp = tempfile.mkdtemp(prefix='kunci-')
    try:
        subprocess.run(['pdftoppm', '-png', '-gray', '-scale-to', str(CFG['skala']),
                        '-f', str(hal), '-l', str(hal), pdf, f'{tmp}/p'],
                       check=True, capture_output=True)
        img = sorted(f for f in os.listdir(tmp) if f.endswith('.png'))[0]
        r = subprocess.run(['tesseract', f'{tmp}/{img}', 'stdout', '-l', 'eng',
                            '--psm', CFG['psm'], 'tsv'],
                           capture_output=True, text=True, errors='ignore',
                           env=_env_tess())
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    open(simpan, 'w', encoding='utf-8').write(r.stdout)
    return r.stdout


def token_tsv(teks):
    out = []
    for baris in teks.splitlines()[1:]:
        f = baris.split('\t')
        if len(f) < 12 or not f[11].strip():
            continue
        try:
            conf = float(f[10])
        except ValueError:
            continue
        if conf < CFG['conf']:
            continue
        # TSV: 6=left 7=top 8=width 9=height (bukan kanan/bawah)
        x0, y0, w, h = int(f[6]), int(f[7]), int(f[8]), int(f[9])
        out.append((x0, y0, x0 + w, y0 + h, f[11].strip(), conf))
    return out


def susun_baris(tok):
    """Kelompok token ikut baris (tengah-y), kemudian ikut x."""
    if not tok:
        return []
    tinggi = sorted(y1 - y0 for _, y0, _, y1, _, _ in tok)[len(tok) // 2] or 20
    tok = sorted(tok, key=lambda t: ((t[1] + t[3]) / 2, t[0]))
    baris, kini, pusat = [], [], None
    for t in tok:
        yc = (t[1] + t[3]) / 2
        if pusat is None or abs(yc - pusat) <= tinggi * CFG['toleran_baris']:
            kini.append(t)
            pusat = yc if pusat is None else (pusat + yc) / 2
        else:
            baris.append(sorted(kini, key=lambda x: x[0]))
            kini, pusat = [t], yc
    if kini:
        baris.append(sorted(kini, key=lambda x: x[0]))
    return baris


def pecah(tok):
    """Pecah token melekat (`1C1ID2ID31B`) jadi satu aksara satu kotak.

    Jadual tanpa garis sel membuat tesseract gabungkan sel berjiran. Kita
    agihkan lebar token secara sama rata supaya setiap aksara ada x sendiri —
    cukup untuk susun semula ikut lajur.
    """
    out = []
    for x0, y0, x1, y1, teks, conf in tok:
        if len(teks) > 1 and re.search(r'\d', teks) and re.search(r'[ABCD]', teks.upper()):
            w = (x1 - x0) / len(teks)
            for i, c in enumerate(teks):
                out.append((int(x0 + i * w), y0, int(x0 + (i + 1) * w), y1, c, conf))
        else:
            out.append((x0, y0, x1, y1, teks, conf))
    return out


def baca_jadual(tok):
    """Jadual kunci: lajur x = kumpulan 10 soalan, baris y = soalan dalam kumpulan.

    Jauh lebih tahan daripada membaca nombor: nombor `11` kerap hilang satu digit
    (`1. D 1. D 21. C`), tetapi kedudukan lajur kekal. Isi ikut lajur
    (1–10 lajur pertama, 11–20 kedua, …) dan sahkan grid tepat jumlah×lajur.
    """
    hur = []
    for t in tok:
        h = huruf_dari(t[4])
        if h:
            hur.append((t[0], (t[1] + t[3]) / 2, h))
    if len(hur) < CFG['jumlah'] * 0.8:
        return {}
    lebar = sorted(t[2] - t[0] for t in tok)[len(tok) // 2] or 20
    hur.sort()
    lajur = []
    for x, y, h in hur:
        if lajur and x - lajur[-1][-1][0] <= lebar * 1.5:
            lajur[-1].append((x, y, h))
        else:
            lajur.append([(x, y, h)])
    lajur = [c for c in lajur if len(c) >= 3]
    if not lajur:
        return {}
    # Satu lajur = jadual menegak 40 baris (paling biasa pada skema imbas).
    baris = CFG['jumlah'] // len(lajur)
    if baris * len(lajur) != CFG['jumlah'] or any(len(c) != baris for c in lajur):
        return {}
    hasil = {}
    for i, c in enumerate(lajur):
        for j, (_, _, h) in enumerate(sorted(c, key=lambda z: z[1])):
            hasil[i * baris + j + 1] = h
    kira = {}
    for h in hasil.values():
        kira[h] = kira.get(h, 0) + 1
    # jadual sebenar hampir seimbang; taburan pelik = bukan jadual kunci
    if len(kira) < 3 or max(kira.values()) > CFG['jumlah'] // 2:
        return {}
    return hasil


def baca_baris(baris):
    """Setiap baris: pasangan `nombor huruf` (boleh 4 pasang — jadual 4 lajur)."""
    pasangan = []
    for b in baris:
        i = 0
        while i < len(b) - 1:
            t = b[i]
            if not t[4].isdigit():
                i += 1
                continue
            angka, j = t[4], i + 1
            # nombor terpecah oleh pecah(): gabung digit yang bersambung rapat
            while j < len(b) and b[j][4].isdigit() and \
                    b[j][0] - b[j - 1][2] <= max(1, b[j][2] - b[j][0]) * 0.3:
                angka += b[j][4]
                j += 1
            n = nombor_dari(angka)
            if n is not None:
                for k in (j, j + 1):
                    if k >= len(b):
                        break
                    h = huruf_dari(b[k][4])
                    if h and b[k][0] - b[j - 1][2] < CFG['jarak_x']:
                        pasangan.append((n, h, b[k][5]))
                        i = k
                        break
            i += 1
    return pasangan


def baca_teks(t):
    """Fallback tanpa koordinat: `1. D` / `2D` dalam satu baris."""
    t = re.sub(r'[ \t]+', ' ', t.upper())
    pasangan = []
    for m in re.finditer(r'(?<![\d/])(\d{1,2})\s*[.):]?\s*([ABCD])(?![\w/])', t):
        n = int(m.group(1))
        if 1 <= n <= CFG['jumlah']:
            pasangan.append((n, m.group(2), 90))
    return pasangan


def pilih(pasangan):
    """Satu huruf per soalan; undi majoriti bila ada pertembungan."""
    undi = {}
    for n, h, _ in pasangan:
        undi.setdefault(n, {}).setdefault(h, 0)
        undi[n][h] += 1
    hasil, ragu = {}, []
    for n, c in undi.items():
        susun = sorted(c.items(), key=lambda kv: -kv[1])
        if len(susun) > 1 and susun[0][1] == susun[1][1]:
            # seri = jangan teka; satu huruf salah lebih buruk daripada tiada
            ragu.append(n)
            continue
        hasil[n] = susun[0][0]
    return hasil, ragu


def calon_halaman(src, stem):
    """Halaman yang ada ≥min_huruf aksara A–D (jadual kunci, bukan lembaran jawapan).

    Kira aksara, bukan token: OCR sering melekatkan sel jadual (`1 C1ID2ID31B`),
    jadi sempadan kata tak boleh dipercayai.
    """
    d = f'{P.KERJA}/ocr/{src}/skema/{stem}'
    if not os.path.isdir(d):
        return []
    out = []
    for f in sorted(os.listdir(d)):
        if not f.endswith('.txt'):
            continue
        t = open(f'{d}/{f}', encoding='utf-8', errors='ignore').read().upper()
        n = len(re.findall(r'[ABCD]', t))
        if n >= CFG['min_huruf']:
            out.append((n, int(re.search(r'(\d+)', f).group(1)), t))
    return sorted(out, reverse=True)


def teks_pdf(pdf):
    """Lapisan teks PDF dengan susun atur lajur dikekalkan (bila ada).

    Sesetengah skema dijana digital — teksnya tepat, tiada OCR diperlukan.
    Yang diimbas (CamScanner) pulangkan kosong.
    """
    r = subprocess.run(['pdftotext', '-layout', pdf, '-'],
                       capture_output=True, text=True)
    return r.stdout


def _kelompok(nilai, jurang=None):
    """Kelompokkan nilai 1D jadi pusat kelompok (untuk lajur/baris jadual)."""
    nilai = sorted(nilai)
    if not nilai:
        return []
    if jurang is None:
        beza = [b - a for a, b in zip(nilai, nilai[1:]) if b - a > 0]
        jurang = max(15, (sorted(beza)[len(beza) // 2] * 1.6) if beza else 15)
    out = [[nilai[0]]]
    for v in nilai[1:]:
        if v - out[-1][-1] <= jurang:
            out[-1].append(v)
        else:
            out.append([v])
    return [sum(c) / len(c) for c in out]


def _pilih_kelompok(pusat, n):
    """Ambil `n` kelompok teramai (jiran terdekat dulu), buang yang terpencil."""
    if len(pusat) <= n:
        return sorted(pusat)
    # buang kelompok yang jaraknya paling jauh dari jiran terdekatnya
    # (huruf dari tajuk/nota kaki, bukan sel jadual)
    buang = set()
    while len(pusat) - len(buang) > n:
        calon = [p for p in pusat if p not in buang]
        jauh = max(calon, key=lambda p: min(abs(p - q) for q in calon if q != p))
        buang.add(jauh)
    return sorted(p for p in pusat if p not in buang)


def _dimensi(jumlah):
    """Pasangan (lajur, baris) yang mungkin bagi jumlah soalan (K1 = 40)."""
    return [(c, jumlah // c) for c in (1, 2, 4, 5, 8, 10, 20)
            if jumlah % c == 0]


def _sel(hur, lajur, baris, n_lajur, n_baris, jarak_x, jarak_y):
    """Letak setiap huruf dalam sel; abaikan huruf di luar grid.

    Skema imbas kerap menyelitkan huruf dari tajuk/nota kaki. Huruf yang jauh
    dari pusat lajur/baris dibuang, bukan menggagalkan bacaan. Sel dengan dua
    huruf BERBEZA = jadual tidak selamat dibaca.
    """
    g = {}
    for x, y, h, _, _ in hur:
        i = min(range(n_lajur), key=lambda k: abs(lajur[k] - x))
        j = min(range(n_baris), key=lambda k: abs(baris[k] - y))
        if abs(lajur[i] - x) > jarak_x or abs(baris[j] - y) > jarak_y:
            continue
        g.setdefault((i, j), set()).add(h)
    if len(g) != n_lajur * n_baris or any(len(v) != 1 for v in g.values()):
        return {}
    return {k: next(iter(v)) for k, v in g.items()}


def _nombor_soalan(i, j, n_lajur, n_baris, susunan):
    """Nombor soalan bagi sel (lajur i, baris j) ikut susunan jadual."""
    if susunan == 'baris':            # 1 2 3 4 / 5 6 7 8 ...
        return j * n_lajur + i + 1
    return i * n_baris + j + 1        # 1..10 lajur 1, 11..20 lajur 2, ...


def _uji_saksi(angka, hur, lajur, baris, n_lajur, n_baris, susunan):
    """Kira berapa nombor soalan yang SEPADAN dengan kedudukan hurufnya.

    Nombor dicetak di kiri hurufnya, dan kedudukannya kerap di tengah antara
    dua lajur — jadi lajur TIDAK boleh diambil dari x nombor. Pasangan dibuat
    ikut baris yang sama (huruf pertama di kanan nombor), kemudian nombor
    dibandingkan dengan nombor yang sepatutnya bagi sel huruf itu.
    """
    jarak_baris = min((b - a for a, b in zip(baris, baris[1:])), default=0)
    jarak_lajur = min((b - a for a, b in zip(lajur, lajur[1:])), default=0)
    if not jarak_baris:
        return 0, 0
    saksi = setuju = 0
    for x, y, n in angka:
        dekat = [h for h in hur
                 if abs(h[1] - y) <= jarak_baris * 0.5
                 and 0 < h[0] - x <= (jarak_lajur * 0.9 if jarak_lajur else 400)]
        if not dekat:
            continue
        hx, _, _, _, _ = min(dekat, key=lambda h: h[0] - x)
        i = min(range(n_lajur), key=lambda k: abs(lajur[k] - hx))
        j = min(range(n_baris), key=lambda k: abs(baris[k] - y))
        if abs(lajur[i] - hx) > jarak_lajur * 0.5 or abs(baris[j] - y) > jarak_baris * 0.5:
            continue
        saksi += 1
        if n == _nombor_soalan(i, j, n_lajur, n_baris, susunan):
            setuju += 1
    return saksi, setuju


def baca_grid(tok):
    """Baca jadual kunci ikut KEDUDUKAN, bukan ikut nombor.

    Skema imbas kerap kehilangan nombor soalan tetapi hurufnya kekal pada
    kedudukannya (`A@1160` tanpa `4` di kirinya). Jadi huruf dikelompokkan
    jadi lajur × baris, setiap sel mesti tepat satu huruf, dan nombor yang
    sempat dibaca dipakai sebagai SAKSI bagi susunan jadual (lajur-major atau
    baris-major). Pulangkan `(hasil, (saksi, setuju, susunan))`; `hasil` hanya
    lengkap bila semua 40 sel terisi — pengesahan berlaku di `_grid_halaman`.
    """
    hur, angka = [], []
    for t in tok:
        h = huruf_dari(t[4])
        if h:
            hur.append((t[0], (t[1] + t[3]) / 2, h, t[2] - t[0], t[3] - t[1]))
        n = nombor_dari(t[4])
        if n is not None:
            angka.append((t[0], (t[1] + t[3]) / 2, n))
    if len(hur) < CFG['jumlah'] * 0.8:
        return {}, (0, 0, '')

    # Toleransi ikut saiz huruf: satu baris/kolum = jarak lebih besar daripada
    # tinggi/lebar aksara. Median sahaja tidak boleh dipakai — jarak baris yang
    # sekata menjadikan semua baris bercantum.
    lebar = sorted(w for _, _, _, w, _ in hur)[len(hur) // 2] or 20
    tinggi = sorted(h for _, _, _, _, h in hur)[len(hur) // 2] or 20
    jarak_x, jarak_y = lebar * 1.2, tinggi * 0.8
    lajur_awal = _kelompok([x for x, _, _, _, _ in hur], lebar * 2.5)
    baris_awal = _kelompok([y for _, y, _, _, _ in hur], tinggi * 0.9)

    terbaik = ({}, (0, 0, ''))
    for n_lajur, n_baris in _dimensi(CFG['jumlah']):
        if len(lajur_awal) < n_lajur or len(baris_awal) < n_baris:
            continue
        # buang kelompok palsu: ambil n_lajur/n_baris teramai sahaja
        lajur = _pilih_kelompok(lajur_awal, n_lajur)
        baris = _pilih_kelompok(baris_awal, n_baris)
        sel = _sel(hur, lajur, baris, n_lajur, n_baris, jarak_x * 1.6, jarak_y)
        if not sel:
            continue
        for susunan in ('lajur', 'baris'):
            saksi, setuju = _uji_saksi(angka, hur, lajur, baris, n_lajur, n_baris, susunan)
            hasil = {_nombor_soalan(i, j, n_lajur, n_baris, susunan): h
                     for (i, j), h in sel.items()}
            kira = {}
            for h in hasil.values():
                kira[h] = kira.get(h, 0) + 1
            # jadual kunci sebenar hampir seimbang; taburan pelik = bukan jadual
            if len(kira) < 3 or max(kira.values()) > CFG['jumlah'] * 0.6:
                continue
            # pilih tafsiran yang paling banyak nombor SEPADAN (bukan yang pertama)
            if setuju > terbaik[1][1] or (setuju == terbaik[1][1] and saksi > terbaik[1][0]):
                terbaik = (hasil, (saksi, setuju, susunan))
    return terbaik


def _grid_halaman(pdf, hal, kertas):
    """Baca grid pada beberapa skala render; terima hanya bila disahkan.

    Dua bukti diterima: (a) saksi nombor kuat — ≥`saksi_min` nombor sepadan dan
    ≥`saksi` daripadanya betul; (b) dua skala render berbeza beri 40 huruf yang
    SAMA. Skala tunggal tanpa saksi ditolak, kerana satu huruf tersalah susun
    akan memberi jawapan salah tanpa disedari.
    """
    asal = (CFG['skala'], CFG['psm'])
    calon = {}
    try:
        for pas in [p for p in CFG['undi'].split(',') if p]:
            skala, _, psm = pas.partition(':')
            CFG['skala'], CFG['psm'] = int(skala), psm or asal[1]
            try:
                g, (saksi, setuju, _) = baca_grid(pecah(token_tsv(tsv(pdf, hal, kertas))))
            except Exception:
                continue
            if len(g) != CFG['jumlah']:
                continue
            # nombor yang bercanggah = tafsiran salah; tolak serta-merta walau
            # skala lain bersetuju (kesilapan susunan berulang pada semua skala).
            if saksi >= 5 and setuju < saksi * CFG['saksi']:
                continue
            s = ''.join(g[i] for i in range(1, CFG['jumlah'] + 1))
            calon.setdefault(s, []).append((saksi, setuju, CFG['skala']))
            if saksi >= CFG['saksi_min'] and setuju >= saksi * CFG['saksi']:
                return {i + 1: c for i, c in enumerate(s)}, 'grid-saksi', saksi, setuju
            # tiada nombor boleh dibaca langsung: dua skala mesti sepakat
            if len(calon[s]) >= CFG['undi_min']:
                return {i + 1: c for i, c in enumerate(s)}, f'grid-undi{len(calon[s])}', saksi, setuju
    finally:
        CFG['skala'], CFG['psm'] = asal
    return {}, 'grid', 0, 0


def _cuba_halaman(calon, pdf, kertas):
    """Cuba setiap halaman calon; grid disahkan diutamakan atas bacaan nombor."""
    terbaik = None
    for _, hal, teks_hal in calon[:CFG['maks_calon']]:
        grid, kaedah_grid, _, _ = _grid_halaman(pdf, hal, kertas)
        if len(grid) == CFG['jumlah']:
            # grid lengkap + disahkan (saksi atau dua skala sepakat) = penuh
            return ((CFG['jumlah'], 0), grid, kaedah_grid, hal, 'penuh')
        tok = pecah(token_tsv(tsv(pdf, hal, kertas)))
        hasil, ragu, kaedah = baca_jadual(tok), [], 'jadual'
        if not hasil:
            hasil, ragu = pilih(baca_baris(susun_baris(tok)))
            kaedah = 'tsv'
        if len(hasil) < CFG['min_pasangan']:
            hasil, ragu = pilih(baca_teks(teks_hal))
            kaedah = 'teks'
        markah = (len(hasil), -len(ragu))
        if terbaik is None or markah > terbaik[0]:
            sebab = ('penuh' if len(hasil) == CFG['jumlah'] and not ragu
                     else 'ragu ' + ','.join(map(str, ragu[:5])) if ragu
                     else f'hanya {len(hasil)}/{CFG["jumlah"]}')
            terbaik = (markah, hasil, kaedah, hal, sebab)
        if markah == (CFG['jumlah'], 0):
            break
    return terbaik


def _v6_norm(t):
    if t == 'G' or t in ('Cc', 'cC', 'cc', 'CC', '¢', 'c'):
        return 'C'
    if t == 'S':
        return '5'
    if t in ('O', 'o'):
        return '0'
    if re.fullmatch(r'[IlL]+', t) and len(t) <= 2:
        t = '1' * len(t)
    if re.search(r'\d', t) or re.fullmatch(r'[A-D][IlL]{1,2}[A-D]', t):
        t = t.replace('I', '1').replace('l', '1').replace('L', '1')
    if re.search(r'\d', t):
        t = t.replace('S', '5').replace('O', '0').replace('o', '0')
    return t


def _v6_bersih(baris):
    baris = baris.replace('¢', ' C ').replace('€', ' C ')
    baris = re.sub(r'[\[\]\(\)\{\},.:;/\\|]', ' ', baris)
    return baris.split()


def _v6_parse_baris(baris, maps, nmaks):
    ttoks = [_v6_norm(t) for t in _v6_bersih(baris)]
    lets, nums = [], []
    for tt in ttoks:
        if len(tt) == 1 and tt.upper() in 'ABCD':
            lets.append(tt.upper())
        if re.search(r'\d', tt) and re.search(r'[ABCD]', tt):
            for mm in re.finditer(r'([ABCD])', tt):
                lets.append(mm.group(1))
        for mm in re.finditer(r'(\d{1,2})', tt):
            n = int(mm.group(1))
            if 1 <= n <= nmaks:
                nums.append(n)
    lajur = CFG['lajur_jadual']
    baris = max(1, nmaks // lajur)
    if len(lets) == lajur and len(nums) >= lajur - 1:
        best = None
        for r in range(1, baris + 1):
            s = {r + baris * j for j in range(lajur)}
            c = len(set(nums) & s)
            if best is None or c > best[0]:
                best = (c, r)
        if best and best[0] >= lajur - 1:
            r = best[1]
            for j, h in enumerate(lets):
                maps[r + baris * j].append((h, 2))
            return
    separuh = nmaks // 2
    if len(lets) == 2 and len(nums) == 2 and abs(nums[0] - nums[1]) == separuh:
        a, b = nums
        r = min(a, b)
        if 1 <= r <= separuh:
            order = [lets[0], lets[1]] if a < b else [lets[1], lets[0]]
            maps[r].append((order[0], 2))
            maps[r + separuh].append((order[1], 2))
            return
    for i, tt in enumerate(ttoks):
        if len(tt) == 1 and tt.upper() in 'ABCD':
            if i > 0:
                pv = ttoks[i - 1]
                if re.fullmatch(r'\d{1,2}', pv):
                    n = int(pv)
                    if 1 <= n <= nmaks:
                        maps[n].append((tt.upper(), 1))
        elif re.search(r'\d', tt) and re.search(r'[ABCD]', tt):
            for mm in re.finditer(r'(\d{1,2})\s*([ABCD])', tt):
                n = int(mm.group(1))
                if 1 <= n <= nmaks:
                    maps[n].append((mm.group(2), 1))


def _v6_parse(teks, nmaks=None):
    if nmaks is None:
        nmaks = CFG['jumlah']
    maps = collections.defaultdict(list)
    for baris in teks.splitlines():
        _v6_parse_baris(baris, maps, nmaks)
    return maps


def _v6_pilih(maps, nmaks=None):
    if nmaks is None:
        nmaks = CFG['jumlah']
    out = {}
    for q in sorted(maps):
        if not (1 <= q <= nmaks) or not maps[q]:
            continue
        undi = collections.defaultdict(int)
        for h, w in maps[q]:
            undi[h] += w
        out[q] = max(undi.items(), key=lambda kv: kv[1])[0]
    return out


def _v6_tsv_teks(teks_tsv):
    tok = token_tsv(teks_tsv)
    return '\n'.join(' '.join(t[4] for t in b) for b in susun_baris(tok))


def _halaman_pdf(pdf):
    try:
        r = subprocess.run(['pdfinfo', pdf], capture_output=True, text=True)
        for baris in r.stdout.splitlines():
            if baris.startswith('Pages:'):
                return int(baris.split()[1])
    except Exception:
        pass
    return 0


def _ocr_halaman(pdf, hal, kertas, psm):
    os.makedirs(CFG['ocr_cache'], exist_ok=True)
    nama = re.sub(r'[^A-Za-z0-9]+', '-',
                  f'{kertas}-p{hal:03d}-r{CFG["dpi"]}-m{psm}') + '.txt'
    simpan = f"{CFG['ocr_cache']}/{nama}"
    if os.path.exists(simpan) and os.path.getsize(simpan) > 0:
        return open(simpan, encoding='utf-8', errors='ignore').read()
    tmp = tempfile.mkdtemp(prefix='kunci-ocr-')
    try:
        base = f'{tmp}/p'
        subprocess.run(['pdftoppm', '-png', '-gray', '-r', str(CFG['dpi']),
                        '-f', str(hal), '-l', str(hal), '-singlefile', pdf, base],
                       check=True, capture_output=True)
        r = subprocess.run(['tesseract', base + '.png', 'stdout', '-l', 'eng',
                            '--psm', str(psm)],
                           capture_output=True, text=True, errors='ignore',
                           env=_env_tess())
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    open(simpan, 'w', encoding='utf-8').write(r.stdout)
    return r.stdout


def _render_halaman(pdf, hal, tmp, skala=None):
    if skala is None:
        skala = CFG['skala']
    base = f'{tmp}/p'
    subprocess.run(['pdftoppm', '-png', '-gray', '-scale-to', str(skala),
                    '-f', str(hal), '-l', str(hal), '-singlefile', pdf, base],
                   check=True, capture_output=True)
    return base + '.png'


def _dimensi_gambar(img):
    r = subprocess.run(['magick', 'identify', '-format', '%w %h', img],
                       capture_output=True, text=True, check=True)
    w, h = map(int, r.stdout.split())
    return w, h


def _v6_nombor(t):
    t = t.strip(' .:,;|[]()_').replace('I', '1').replace('l', '1').replace('|', '1')
    t = t.rstrip('.,')
    if re.fullmatch(r'\d{1,2}', t):
        n = int(t)
        if 1 <= n <= CFG['jumlah']:
            return n
    return None


def _v6_kelompok_nombor(toks, W):
    xs = []
    for x0, y0, x1, y1, t, c in toks:
        n = _v6_nombor(t)
        if n is not None:
            xs.append(((x0 + x1) / 2, y0, y1, n))
    xs.sort()
    thr = W * CFG['crop_kelompok']
    groups = []
    for it in xs:
        if groups and it[0] - groups[-1][-1][0] <= thr:
            groups[-1].append(it)
        else:
            groups.append([it])
    return [g for g in groups if len(g) >= CFG['crop_min_tok']]


def _v6_geo_crop(img, toks, lebar):
    W, H = _dimensi_gambar(img)
    groups = _v6_kelompok_nombor(toks, W)
    if not groups:
        return W, H, []
    centers = sorted(sum(it[0] for it in g) / len(g) for g in groups)
    if len(centers) >= 2:
        pitch = (centers[-1] - centers[0]) / (len(centers) - 1)
    else:
        pitch = W * 0.25
    if len(centers) == 3:
        mins = [min(it[3] for it in g) for g in groups]
        if min(mins) >= 10:
            centers = [centers[0] - pitch] + centers
        else:
            centers = centers + [centers[-1] + pitch]
    items = []
    for g in groups:
        for xc, y0, y1, n in g:
            items.append((y0, y1, (y0 + y1) / 2, y1 - y0))
    hs = sorted(it[3] for it in items)
    hmed = hs[len(hs) // 2] or 20
    tol = hmed * CFG['crop_row_tol']
    ycs = sorted(it[2] for it in items)
    rows = []
    for yc in ycs:
        if rows and yc - rows[-1][-1] <= tol:
            rows[-1].append(yc)
        else:
            rows.append([yc])
    rcenters = [sum(r) / len(r) for r in rows]
    gaps = [b - a for a, b in zip(rcenters, rcenters[1:]) if b - a > 0]
    med = sorted(gaps)[len(gaps) // 2] if gaps else 0
    runs = []
    for i, yc in enumerate(rcenters):
        if runs and yc - rcenters[runs[-1][-1]] <= med * CFG['crop_row_gap']:
            runs[-1].append(i)
        else:
            runs.append([i])
    best = max(runs, key=lambda rr: (len(rr), rr[-1] - rr[0]))
    lo = rcenters[best[0]] - 0.5 * (med or 100)
    hi = rcenters[best[-1]] + 0.5 * (med or 100)
    keep = [it for it in items if lo <= it[2] <= hi]
    ytop = min(it[0] for it in keep)
    ybot = max(it[1] for it in keep)
    y0 = int(max(0, ytop - CFG['crop_y_margin'] * pitch))
    y1 = int(min(H, ybot + CFG['crop_y_margin'] * pitch))
    out = []
    for i, cx in enumerate(centers[:CFG['lajur_jadual']]):
        x0 = int(max(0, cx - CFG['crop_x_kiri'] * pitch))
        w = int(lebar * pitch)
        if w <= 0 or x0 >= W:
            continue
        out.append((x0, y0, min(W, x0 + w), y1))
    return W, H, out


def _crop_ocr(pdf, hal, img, box):
    os.makedirs(CFG['crop_cache'], exist_ok=True)
    x0, y0, x1, y1 = box
    key = hashlib.sha1(
        f'{pdf}|{hal}|{box}|{CFG["crop_target"]}|{CFG["crop_psm"]}|{CFG["skala"]}'.encode()
    ).hexdigest()[:12]
    simpan = f"{CFG['crop_cache']}/{key}.txt"
    if os.path.exists(simpan) and os.path.getsize(simpan) > 0:
        return open(simpan, encoding='utf-8', errors='ignore').read()
    tmp = f"{CFG['crop_cache']}/{key}.png"
    subprocess.run(['magick', img, '-crop', f'{x1 - x0}x{y1 - y0}+{x0}+{y0}', '+repage',
                    '-resize', f'{CFG["crop_target"]}x', '-colorspace', 'Gray', tmp],
                   check=True, capture_output=True)
    try:
        r = subprocess.run(['tesseract', tmp, 'stdout', '-l', 'eng',
                            '--psm', str(CFG['crop_psm'])],
                           capture_output=True, text=True, errors='ignore',
                           env=_env_tess())
    finally:
        try:
            os.remove(tmp)
        except OSError:
            pass
    open(simpan, 'w', encoding='utf-8').write(r.stdout)
    return r.stdout


def _v6_psm6_halaman(pdf, hal, img, skala=None):
    if skala is None:
        skala = CFG['skala']
    os.makedirs(CFG['crop_cache'], exist_ok=True)
    key = hashlib.sha1(
        f'{pdf}|{hal}|whole|{CFG["psm_fallback"]}|{skala}'.encode()
    ).hexdigest()[:12]
    simpan = f"{CFG['crop_cache']}/whole-{key}.txt"
    if os.path.exists(simpan) and os.path.getsize(simpan) > 0:
        return open(simpan, encoding='utf-8', errors='ignore').read()
    r = subprocess.run(['tesseract', img, 'stdout', '-l', 'eng',
                        '--psm', str(CFG['psm_fallback'])],
                       capture_output=True, text=True, errors='ignore',
                       env=_env_tess())
    open(simpan, 'w', encoding='utf-8').write(r.stdout)
    return r.stdout


def _id_kertas(nama):
    nama = (nama or '').strip()
    return nama[:-4] if nama.lower().endswith('.pdf') else nama


def baca_betulan():
    out = {}
    path = CFG.get('betulan')
    if not path or not os.path.exists(path):
        return out
    for r in csv.DictReader(open(path, encoding='utf-8')):
        k = _id_kertas(r.get('kertas'))
        if not k:
            continue
        try:
            q = int(r.get('soalan'))
        except (TypeError, ValueError):
            continue
        out.setdefault(k, {})[q] = (r.get('huruf') or '').strip().upper()
    return out


def _v6_baca(pdf, kertas):
    """Pembaca hibrid v6: teks PDF -> OCR psm4 -> psm3 -> crop lajur -> psm6."""
    jml = CFG['jumlah']
    hasil = _v6_pilih(_v6_parse(teks_pdf(pdf), jml), jml)
    kaedah = 'teks-pdf'
    if len(hasil) == jml:
        return hasil, kaedah, 'lapisan teks PDF'
    kaedah = 'hibrid-v6'

    n_hal = _halaman_pdf(pdf) or 1
    n_hal = min(n_hal, CFG['maks_halaman'])
    m4 = collections.defaultdict(list)
    m3 = collections.defaultdict(list)
    pas4 = {}
    for hal in range(1, n_hal + 1):
        p4 = _v6_parse(_ocr_halaman(pdf, hal, kertas, CFG['psm']), jml)
        pas4[hal] = len(p4)
        for q, hs in p4.items():
            m4[q].extend(hs)
        p3 = _v6_parse(_ocr_halaman(pdf, hal, kertas, CFG['psm_fill']), jml)
        for q, hs in p3.items():
            m3[q].extend(hs)
    bersama = set(m4) & set(m3)
    setuju = sum(1 for q in bersama
                 if {h for h, _ in m4[q]} & {h for h, _ in m3[q]})
    isi_psm3 = (not bersama) or setuju >= CFG['setuju_psm'] * len(bersama)
    for q in range(1, jml + 1):
        if q in hasil:
            continue
        if m4.get(q):
            hasil[q] = _v6_pilih({q: m4[q]}, jml)[q]
        elif isi_psm3 and m3.get(q):
            hasil[q] = _v6_pilih({q: m3[q]}, jml)[q]

    if len(hasil) < jml:
        calon_hal = [h for h in range(1, n_hal + 1)
                     if pas4.get(h, 0) >= CFG['crop_min_halaman']]
        lebars = [float(x) for x in CFG['crop_lebar'].split(',') if x.strip()]
        cm = collections.defaultdict(list)
        for hal in calon_hal:
            tmp = tempfile.mkdtemp(prefix='kunci-crop-')
            try:
                img = _render_halaman(pdf, hal, tmp)
                toks = token_tsv(tsv(pdf, hal, kertas))
                for w in lebars:
                    _, _, boxes = _v6_geo_crop(img, toks, w)
                    for box in boxes:
                        teks = _crop_ocr(pdf, hal, img, box)
                        for q, hs in _v6_parse(teks, jml).items():
                            cm[q].extend(hs)
            finally:
                shutil.rmtree(tmp, ignore_errors=True)
        crop = _v6_pilih(cm, jml)
        crop_undi = {}
        for q, hs in cm.items():
            u = collections.defaultdict(int)
            for h, w in hs:
                u[h] += w
            crop_undi[q] = u
        for q, h in crop.items():
            if not h:
                continue
            if q not in hasil:
                hasil[q] = h
            elif CFG['crop_utamakan'] and \
                    crop_undi[q].get(h, 0) >= CFG['crop_override_min']:
                hasil[q] = h

    if len(hasil) < jml:
        calon6 = sorted(set([1] + [h for h, n in pas4.items()
                                   if n >= CFG['crop_min_halaman']]))[:CFG['maks_calon']]
        skala_list = [int(x) for x in CFG['skala_fallback'].split(',') if x.strip()]
        if CFG['skala'] not in skala_list:
            skala_list.append(CFG['skala'])
        for hal in calon6:
            m6 = collections.defaultdict(list)
            for skala in skala_list:
                tmp = tempfile.mkdtemp(prefix='kunci-psm6-')
                try:
                    img = _render_halaman(pdf, hal, tmp, skala)
                    teks = _v6_psm6_halaman(pdf, hal, img, skala)
                finally:
                    shutil.rmtree(tmp, ignore_errors=True)
                for q, hs in _v6_parse(teks, jml).items():
                    m6[q].extend(hs)
            res6 = _v6_pilih(m6, jml)
            if len(res6) < CFG['crop_min_pasangan']:
                continue
            for q, h in res6.items():
                if h and q not in hasil:
                    hasil[q] = h

    return hasil, kaedah, f'{len(hasil)}/{jml}'


def baca_kertas(kertas, skema, src_skema):
    stem = os.path.splitext(skema)[0]
    pdf = f'{P.CORPUS}/{src_skema}/skema/{skema}'
    if not os.path.exists(pdf):
        return [], 'gagal', f'PDF tiada: {src_skema}/skema/{skema}'

    hasil, kaedah, sebab = _v6_baca(pdf, kertas)
    hal = 0

    # Laluan grid lama dikekalkan: skema yang jadualnya lengkap tetapi OCR
    # teks gagal (cth 1805) masih dipulihkan oleh grid disahkan.
    if len(hasil) < CFG['min_pasangan']:
        calon = calon_halaman(src_skema, stem)
        if calon:
            terbaik = _cuba_halaman(calon, pdf, kertas)
            if terbaik is None or terbaik[0] != (CFG['jumlah'], 0):
                asal = (CFG['skala'], CFG['psm'])
                for peringkat in CFG['peringkat2'].split(','):
                    skala, _, psm = peringkat.partition(':')
                    CFG['skala'], CFG['psm'] = int(skala), psm or asal[1]
                    try:
                        kedua = _cuba_halaman(calon, pdf, kertas)
                    finally:
                        CFG['skala'], CFG['psm'] = asal
                    if kedua and (terbaik is None or kedua[0] > terbaik[0]):
                        terbaik = kedua
                    if terbaik and terbaik[0] == (CFG['jumlah'], 0):
                        break
            if terbaik and len(terbaik[1]) == CFG['jumlah'] and \
                    terbaik[2].startswith('grid'):
                hasil = terbaik[1]
                kaedah = terbaik[2]
                hal = terbaik[3]
                sebab = 'grid disahkan'

    betulan = baca_betulan().get(_id_kertas(kertas), {})
    for q, h in betulan.items():
        if h:
            hasil[q] = h
        else:
            hasil.pop(q, None)

    if not hasil:
        return [], 'gagal', f'teks PDF & OCR: {sebab}'
    status = 'penuh' if len(hasil) == CFG['jumlah'] else 'separa'
    return ([(kertas, skema, hal, n, h, kaedah) for n, h in sorted(hasil.items())],
            status, f'halaman {hal}: {sebab}')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--kertas', default='', help='tapis nama fail kertas')
    ap.add_argument('--semula', action='store_true', help='buang cache TSV dahulu')
    ap.add_argument('--jumlah', type=int, help='bilangan soalan (lalai 40)')
    ap.add_argument('--skala', type=int, help='px lebar render halaman')
    ap.add_argument('--conf', type=float, help='ambang keyakinan OCR')
    ap.add_argument('--psm', help='mod segmentasi tesseract')
    ap.add_argument('--dpi', type=int, help='resolusi OCR halaman (lalai 200)')
    ap.add_argument('--psm-isi', dest='psm_fill', help='psm pengisi ruang kosong')
    ap.add_argument('--psm-fallback', dest='psm_fallback', help='psm pembaca halaman penuh')
    ap.add_argument('--skala-fallback', dest='skala_fallback',
                    help='senarai px fallback psm, dipisah koma')
    ap.add_argument('--setuju-psm', dest='setuju_psm', type=float,
                    help='nisbah persetujuan psm4/psm3 untuk isi ruang')
    ap.add_argument('--maks-halaman', dest='maks_halaman', type=int,
                    help='had halaman skema diproses')
    ap.add_argument('--lajur-jadual', dest='lajur_jadual', type=int,
                    help='bilangan lajur jadual kunci')
    ap.add_argument('--crop-lebar', dest='crop_lebar',
                    help='nisbah lebar crop, dipisah koma')
    ap.add_argument('--crop-target', dest='crop_target', type=int,
                    help='lebar px crop sebelum OCR')
    ap.add_argument('--crop-psm', dest='crop_psm', help='psm OCR crop lajur')
    ap.add_argument('--betulan', help='CSV override manual kunci')
    ap.add_argument('--ocr-cache', dest='ocr_cache', help='folder cache OCR v6')
    ap.add_argument('--crop-cache', dest='crop_cache', help='folder cache crop/psm6')
    a = ap.parse_args()
    for k in ('jumlah', 'skala', 'conf', 'psm', 'dpi', 'psm_fill', 'psm_fallback',
              'skala_fallback', 'setuju_psm', 'maks_halaman', 'lajur_jadual',
              'crop_lebar', 'crop_target', 'crop_psm', 'betulan',
              'ocr_cache', 'crop_cache'):
        if getattr(a, k) is not None:
            CFG[k] = getattr(a, k)
    if a.semula:
        shutil.rmtree(CFG['cache'], ignore_errors=True)

    peta = {f: s for s, f in P.senarai('skema')}
    pasangan = {}
    for r in csv.DictReader(open(f'{P.KERJA}/pasangan.csv', encoding='utf-8')):
        kertas = r['kertas'].split('/', 1)[1] if '/' in r['kertas'] else r['kertas']
        pasangan.setdefault(kertas, []).append(r['skema'])

    kertas_obj = [f for _, f in P.senarai('soalan')
                  if P.jenis_dari_nama(f) == 'objektif'
                  and (not a.kertas or a.kertas in f)]
    print(f'kunci: {len(kertas_obj)} kertas objektif, jumlah={CFG["jumlah"]}', flush=True)

    baris, status = [], []
    for f in kertas_obj:
        skema = (pasangan.get(f) or [None])[0]
        if not skema:
            status.append([f, '', '', 0, '', 'gagal', 'tiada skema'])
            continue
        src = peta.get(skema)
        if not src:
            status.append([f, skema, '', 0, '', 'gagal', 'skema bukan dalam senarai'])
            continue
        isi, st, sebab = baca_kertas(f, skema, src)
        baris.extend(isi)
        status.append([f, skema, isi[0][2] if isi else '', len(isi),
                       isi[0][5] if isi else '', st, sebab])
        print(f'  {st:<6} {len(isi):>3}/{CFG["jumlah"]}  {f[:36]:<36} '
              f'<- {skema[:34]:<34} {sebab}', flush=True)

    if a.kertas:
        # larian bertapis menyambung fail sedia ada; tanpa ini kertas lain hilang
        simpan = f'{P.KERJA}/kunci.csv'
        if os.path.exists(simpan):
            dibuang = {f for f in kertas_obj}
            lama = [r for r in csv.DictReader(open(simpan, encoding='utf-8'))
                    if r['kertas'] not in dibuang]
            baris = [[r[k] for k in BARIS] for r in lama] + baris
            simpan_status = f'{P.KERJA}/kunci-status.csv'
            if os.path.exists(simpan_status):
                lama_st = [r for r in csv.DictReader(open(simpan_status, encoding='utf-8'))
                           if r['kertas'] not in dibuang]
                status = [[r[k] for k in STATUS] for r in lama_st] + status
    with open(f'{P.KERJA}/kunci.csv', 'w', newline='', encoding='utf-8') as fh:
        w = csv.writer(fh)
        w.writerow(BARIS)
        w.writerows(baris)
    with open(f'{P.KERJA}/kunci-status.csv', 'w', newline='', encoding='utf-8') as fh:
        w = csv.writer(fh)
        w.writerow(STATUS)
        w.writerows(status)

    kira = {}
    for s in status:
        kira[s[5]] = kira.get(s[5], 0) + 1
    print(f'kunci: {len(baris)} jawapan, {kira} -> kerja/kunci.csv')


if __name__ == '__main__':
    main()
