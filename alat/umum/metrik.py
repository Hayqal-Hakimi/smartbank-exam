#!/usr/bin/env python3
"""Metrik kualiti imej kongsi untuk L1 dan L2-check (baca sahaja).

Formula sama seperti alat/umum/imej.py; ambang diambil dari imej.py supaya
satu sumber. Pulangkan nilai mentah + label.
"""
import os
import re
import subprocess

import imej

AKAR = imej.AKAR
IMEJ = imej.IMEJ
OCR = imej.OCR
KATA_WM = tuple(x.strip() for x in os.environ.get(
    'L1_KATA_WM',
    'spmpaper,whatsapp,wa.me,t.me,telegram,camscanner,cam scanner,'
    'facebook,fb.com,youtube,http://,https://,www.'
).split(',') if x.strip())


def magick(*args):
    r = subprocess.run(['magick', *args], capture_output=True, text=True)
    return r.stdout.strip() if r.returncode == 0 else ''


def teks_ocr_asli(sumber, stem, hal):
    p = os.path.join(OCR, sumber, 'soalan', stem, f'p-{hal:04d}.txt')
    return open(p, errors='ignore').read().lower() if os.path.exists(p) else ''


def ukur(laluan, teks=''):
    """Kira metrik satu imej. `teks` = teks OCR untuk kata kunci watermark."""
    dim = magick(laluan, '-format', '%w %h', 'info:').split()
    w, h = (int(dim[0]), int(dim[1])) if len(dim) == 2 else (0, 0)
    ab = float(w) / h if h else 0.0
    g = magick(laluan, '-colorspace', 'gray', '-format', '%[fx:mean] %[fx:standard_deviation]', 'info:').split()
    cerah, kontras = (float(g[0]), float(g[1])) if len(g) == 2 else (0.0, 0.0)
    t = magick(laluan, '-resize', '50%', '-colorspace', 'gray',
               '-define', 'convolve:scale=!', '-morphology', 'Convolve', 'Laplacian:0',
               '-format', '%[fx:standard_deviation]', 'info:')
    tajam = float(t) if t else 0.0
    b = magick(laluan, '-resize', '25%', '-colorspace', 'gray',
               '-morphology', 'Close', 'Disk:9', '-format', '%[fx:mean] %[fx:standard_deviation]', 'info:').split()
    latar_cerah, latar_sd = (float(b[0]), float(b[1])) if len(b) == 2 else (0.0, 0.0)
    s = magick(laluan, '-resize', '50%', '-background', 'white', '-deskew', '40%',
               '-format', '%[deskew:angle]', 'info:')
    try:
        senget = abs(float(s))
    except ValueError:
        senget = -1.0
    # isi = pecahan lebar/tinggi yang ada dakwat (untuk kesan tepi kosong)
    tri = magick(laluan, '-resize', '25%', '+repage', '-fuzz', '5%', '-trim',
                 '-format', '%w %h', 'info:').split()
    if len(tri) == 2:
        isi_w = round(int(tri[0]) / max(1, round(w * 0.25)), 3)
        isi_h = round(int(tri[1]) / max(1, round(h * 0.25)), 3)
    else:
        isi_w = isi_h = 1.0
    warna = magick(laluan, '-resize', '25%', '-colorspace', 'HSL', '-channel', 'G',
                   '-separate', '+channel', '-format', '%[fx:mean]', 'info:')
    warna = float(warna) if warna else 0.0
    wk = magick(laluan, '-resize', '25%', '-colorspace', 'HSL', '-channel', 'G',
                '-separate', '+channel', '-threshold', '30%', '-format', '%[fx:mean]', 'info:')
    warna_kuat = float(wk) if wk else 0.0
    merah = magick(laluan, '-resize', '25%', '-colorspace', 'sRGB', '-fx',
                   '(r-g>0.10 && r-b>0.10) ? 1 : 0', '-format', '%[fx:mean]', 'info:')
    dakwat_merah = float(merah) if merah else 0.0
    biru = magick(laluan, '-resize', '25%', '-colorspace', 'sRGB', '-fx',
                  '(b-r>0.10 && b-g>0.05) ? 1 : 0', '-format', '%[fx:mean]', 'info:')
    dakwat_biru = float(biru) if biru else 0.0
    teks = (teks or '').lower()
    wm_kata = sum(1 for k in KATA_WM if k and k in teks)
    label = []
    if tajam < imej.T_TAJAM:
        label.append('kabur')
    if cerah < imej.T_CERAH or latar_sd > imej.T_LATAR_SD:
        label.append('kotor')
    if senget > imej.T_SENGET:
        label.append('senget')
    if latar_sd < 0.004 and cerah > 0.97 and warna_kuat > 0.02:
        label.append('calon_screenshot')
    if warna_kuat > imej.T_WARNA:
        label.append('berwarna')
    if dakwat_merah > imej.T_CONTENGAN:
        label.append('contengan')
    if wm_kata:
        label.append('watermark')
    if isi_w < imej.T_ISI or isi_h < imej.T_ISI:
        label.append('tepi_kosong')
    return {
        'lebar': w, 'tinggi': h, 'nisbah': round(ab, 3),
        'isi_w': isi_w, 'isi_h': isi_h,
        'cerah': round(cerah, 4), 'kontras': round(kontras, 4),
        'tajam': round(tajam, 5), 'latar_cerah': round(latar_cerah, 4),
        'latar_sd': round(latar_sd, 5), 'senget': round(senget, 3),
        'warna': round(warna, 4), 'warna_kuat': round(warna_kuat, 4),
        'dakwat_merah': round(dakwat_merah, 5), 'dakwat_biru': round(dakwat_biru, 5),
        'wm_kata': wm_kata, 'label': ','.join(label),
    }


def kunci_fail(laluan):
    """Kunci eksklusif fail untuk penulis berbilang proses (log CSV)."""
    import fcntl
    fp = laluan if os.path.isabs(laluan) else os.path.join(AKAR, laluan)
    os.makedirs(os.path.dirname(fp), exist_ok=True)
    f = open(fp + '.lock', 'w')
    fcntl.flock(f, fcntl.LOCK_EX)
    return f


def tulis_atomik(laluan, teks):
    """Tulis teks ke fail sementara dalam direktori sama kemudian os.replace."""
    import tempfile
    fp = laluan if os.path.isabs(laluan) else os.path.join(AKAR, laluan)
    os.makedirs(os.path.dirname(fp), exist_ok=True)
    fd, tmp = tempfile.mkstemp(prefix=os.path.basename(fp) + '.', suffix='.tmp',
                               dir=os.path.dirname(fp))
    try:
        with os.fdopen(fd, 'w', encoding='utf-8') as f:
            f.write(teks)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp, fp)
    except Exception:
        try:
            os.remove(tmp)
        except OSError:
            pass
        raise


def tambah_log(laluan, baris, lajur, kunci='fail'):
    """Kunci + gabung baris baharu ke log CSV secara atomik (per unit/halaman)."""
    fp = laluan if os.path.isabs(laluan) else os.path.join(AKAR, laluan)
    k = kunci_fail(fp)
    try:
        simpan_merge(fp, baris, lajur, kunci=kunci, akar='/')
    finally:
        k.close()


def simpan_merge(laluan, rows, lajur, kunci='fail', akar=None):
    """Tulis CSV atomik, gabung dengan baris lama ikut `kunci` (baharu menang)."""
    import csv
    import tempfile
    fp = laluan if os.path.isabs(laluan) else os.path.join(akar or AKAR, laluan)
    os.makedirs(os.path.dirname(fp), exist_ok=True)
    lama = []
    if os.path.exists(fp):
        with open(fp, newline='', encoding='utf-8') as f:
            lama = [r for r in csv.DictReader(f) if r.get(kunci)]
    kunci_baru = {r[kunci] for r in rows}
    semua = [r for r in lama if r.get(kunci) not in kunci_baru] + rows
    fd, tmp = tempfile.mkstemp(prefix=os.path.basename(fp) + '.', suffix='.tmp',
                               dir=os.path.dirname(fp))
    try:
        with os.fdopen(fd, 'w', newline='', encoding='utf-8') as f:
            w = csv.DictWriter(f, fieldnames=lajur)
            w.writeheader()
            for r in semua:
                w.writerow({k: r.get(k, '') for k in lajur})
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp, fp)
    except Exception:
        try:
            os.remove(tmp)
        except OSError:
            pass
        raise
