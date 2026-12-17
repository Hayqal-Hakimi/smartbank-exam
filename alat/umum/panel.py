#!/usr/bin/env python3
"""Kesan dan kupas halaman berbilang salinan sisi-demi-sisi (2-up/3-up).

Sesetengah PDF membenamkan beberapa salinan halaman yang sama dalam satu
raster (contoh 3 panel sisi-demi-sisi di bahagian atas halaman). Bila
dirender sebagai satu halaman, teks jadi kecil dan berulang. Modul ini
mengesan panel berulang secara umum (tiada koordinat fail khusus) dan
mengupas satu panel untuk disimpan sebagai halaman biasa.

Ambang boleh diubah melalui env PANEL_* (lihat CFG).
"""
import os
import re
import subprocess

CFG = {
    'lebar_min': float(os.environ.get('PANEL_LEBAR_MIN', '0.85')),
    'tinggi_min': float(os.environ.get('PANEL_TINGGI_MIN', '0.15')),
    'tinggi_maks': float(os.environ.get('PANEL_TINGGI_MAKS', '0.65')),
    'aspek_min': float(os.environ.get('PANEL_ASPEK_MIN', '0.55')),
    'aspek_maks': float(os.environ.get('PANEL_ASPEK_MAKS', '0.90')),
    'iou_min': float(os.environ.get('PANEL_IOU_MIN', '0.12')),
    'mask_lebar': int(os.environ.get('PANEL_MASK_LEBAR', '100')),
    'k_calon': tuple(int(x) for x in os.environ.get('PANEL_K_CALON', '2,3').split(',') if x.strip()),
    'bbox_ambang': os.environ.get('PANEL_BBOX_AMBANG', '92%'),
    'crop_ambang': os.environ.get('PANEL_CROP_AMBANG', '99%'),
    'crop_tinggi_maks': float(os.environ.get('PANEL_CROP_TINGGI_MAKS', '1.35')),
    'mask_ambang': os.environ.get('PANEL_MASK_AMBANG', '82%'),
}


def _magick(*args):
    r = subprocess.run(['magick', *args], capture_output=True)
    if r.returncode != 0:
        raise RuntimeError((r.stderr or b'').decode('utf-8', 'replace').strip()[-160:])
    return r.stdout


def dimensi(laluan):
    out = _magick(laluan, '-format', '%w %h', 'info:').decode().split()
    return int(out[0]), int(out[1])


def _bbox_ambang(laluan, ambang):
    out = _magick(laluan, '-colorspace', 'gray', '-threshold', ambang,
                  '-format', '%@', 'info:').decode().strip()
    m = re.fullmatch(r'(\d+)x(\d+)\+(\d+)\+(\d+)', out)
    if not m:
        return None
    w, h, x, y = (int(v) for v in m.groups())
    return x, y, w, h


def bbox(laluan):
    """Kotak kandungan gelap (x, y, w, h) atau None jika kosong."""
    return _bbox_ambang(laluan, CFG['bbox_ambang'])


def _mask(laluan, x, y, w, h):
    raw = _magick(laluan, '-crop', f'{w}x{h}+{x}+{y}', '+repage',
                  '-colorspace', 'gray', '-resize', f"{CFG['mask_lebar']}x",
                  '-threshold', CFG['mask_ambang'], 'pgm:-')
    if not raw.startswith(b'P5'):
        return None
    parts = raw.split(b'\n', 3)
    if len(parts) < 4:
        return None
    ww, hh = (int(v) for v in parts[1].split()[:2])
    data = parts[3][:ww * hh]
    return ww, hh, bytes(1 if v < 128 else 0 for v in data)


def _luar_sah(luar, bx, by, bw, bh):
    lx, ly, lw, lh = luar
    return (lw <= 1.15 * bw and bh <= lh <= CFG['crop_tinggi_maks'] * bh
            and ly <= by and lx <= bx + 0.05 * bw)


def _iou(a, b):
    inter = union = 0
    for x, y in zip(a, b):
        if x or y:
            union += 1
            if x and y:
                inter += 1
    return inter / union if union else 0.0


def kesan(laluan):
    """Pulangkan (k, aspek) jika halaman ialah k panel berulang; (1, 0) jika tidak."""
    try:
        w, h = dimensi(laluan)
        bb = bbox(laluan)
    except Exception:
        return 1, 0.0
    if not w or not h or not bb:
        return 1, 0.0
    bx, by, bw, bh = bb
    if bw < CFG['lebar_min'] * w:
        return 1, 0.0
    if not (CFG['tinggi_min'] * h <= bh <= CFG['tinggi_maks'] * h):
        return 1, 0.0
    for k in CFG['k_calon']:
        pw = bw // k
        if pw < 100:
            continue
        aspek = pw / bh
        if not (CFG['aspek_min'] <= aspek <= CFG['aspek_maks']):
            continue
        masks = []
        for i in range(k):
            m = _mask(laluan, bx + i * pw, by, pw, bh)
            if not m:
                masks = []
                break
            masks.append(m)
        if len(masks) != k:
            continue
        ww = min(m[0] for m in masks)
        hh = min(m[1] for m in masks)
        arr = [m[2][:ww * hh] for m in masks]
        if all(_iou(arr[i], arr[i + 1]) >= CFG['iou_min'] for i in range(k - 1)):
            return k, round(aspek, 3)
    return 1, 0.0


def kupas(sumber, keluar, k=None, lebar_maks=1200, kualiti=65):
    """Crop satu panel pertama daripada `sumber` dan simpan ke `keluar`.

    Pulangkan (k, aspek) yang digunakan; (1, 0) bermaksud tiada panel dikesan
    dan fail tidak ditulis.
    """
    if k is None:
        k, aspek = kesan(sumber)
    else:
        _, aspek = kesan(sumber)
    if k <= 1:
        return 1, 0.0
    w, h = dimensi(sumber)
    bx, by, bw, bh = bbox(sumber)
    # Ambang longgar (99%) menyertakan ruang jawapan/garis kelabu yang samar;
    # fallback ke bbox kandungan jika hingar melebarkan bbox melebihi had.
    luar = _bbox_ambang(sumber, CFG['crop_ambang'])
    if luar and _luar_sah(luar, bx, by, bw, bh):
        bx, by, bw, bh = luar
    pw = bw // k
    os.makedirs(os.path.dirname(keluar) or '.', exist_ok=True)
    tmp = keluar + f'.tmp-{os.getpid()}.jpg'
    try:
        _magick(sumber, '-crop', f'{pw}x{bh}+{bx}+{by}', '+repage',
                '-resize', f'{lebar_maks}x{lebar_maks}>', '-strip',
                '-quality', str(kualiti), tmp)
        os.replace(tmp, keluar)
    except Exception:
        if os.path.exists(tmp):
            os.remove(tmp)
        raise
    return k, aspek
