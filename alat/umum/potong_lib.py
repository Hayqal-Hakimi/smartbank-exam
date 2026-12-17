#!/usr/bin/env python3
"""Potong satu soalan objektif dari halaman bersih + cantum (multi-halaman)."""
import os, json, subprocess
import numpy as np
from PIL import Image, ImageFilter

R = os.path.expanduser('~/Documents/projects/smartbank-study')

CFG = {
    'bersih': os.path.join(R, 'kerja/umum/bersih'),
    'putar': os.path.join(R, 'kerja/umum/bersih-putar'),
    'margin_frac': float(os.environ.get('POTONG_MARGIN_FRAC', '0.04')),
    'margin_min': int(os.environ.get('POTONG_MARGIN_MIN', '24')),
    'margin_max': int(os.environ.get('POTONG_MARGIN_MAX', '40')),
    'sep_halaman': int(os.environ.get('POTONG_SEP_HALAMAN', '16')),
    'ink': int(os.environ.get('POTONG_INK', '235')),
    'min_px': int(os.environ.get('POTONG_MIN_PX', '2')),
    'kualiti': int(os.environ.get('POTONG_KUALITI', '88')),
    'upscale_min_lebar': int(os.environ.get('POTONG_UPSCALE_MIN_LEBAR', '700')),
    'upscale_min_tinggi': int(os.environ.get('POTONG_UPSCALE_MIN_TINGGI', '300')),
    'upscale_min_faktor': float(os.environ.get('POTONG_UPSCALE_MIN_FAKTOR', '1.15')),
    'upscale_maks_faktor': float(os.environ.get('POTONG_UPSCALE_MAKS_FAKTOR', '2.0')),
    'upscale_unsharp': int(os.environ.get('POTONG_UPSCALE_UNSHARP', '1')),
    'unsharp_radius': float(os.environ.get('POTONG_UNSHARP_RADIUS', '1.0')),
    'unsharp_percent': int(os.environ.get('POTONG_UNSHARP_PERCENT', '60')),
    'unsharp_threshold': int(os.environ.get('POTONG_UNSHARP_THRESHOLD', '3')),
}


def img_path(rel):
    for d in (CFG['putar'], CFG['bersih']):
        fp = os.path.join(d, rel)
        if os.path.isfile(fp):
            return fp
    return None


def load_gray(rel):
    fp = img_path(rel)
    if not fp:
        raise FileNotFoundError(rel)
    return np.array(Image.open(fp).convert('L'))


def ink_bbox(gray, y0, y1):
    h, w = gray.shape
    y0 = max(0, int(y0)); y1 = min(h, int(y1))
    if y1 <= y0:
        return None
    reg = gray[y0:y1] < CFG['ink']
    rows = np.where(reg.sum(axis=1) >= CFG['min_px'])[0]
    if len(rows) == 0:
        return None
    r0, r1 = int(rows.min()), int(rows.max())
    cols = np.where(reg[r0:r1+1].sum(axis=0) >= CFG['min_px'])[0]
    if len(cols) == 0:
        return None
    c0, c1 = int(cols.min()), int(cols.max())
    return (c0, y0 + r0, c1 + 1, y0 + r1 + 1)


def potong_unit(cache, paper, fol, nom, markers, page_meta, out_fp=None, end_page=None):
    """markers: {n: (page, y)}; page_meta: {page: (content_top, content_bottom)}.

    Pulangkan dict maklumat + imej PIL (atau simpan jika out_fp).
    """
    pages = sorted({p for p, _ in markers.values()})
    start = markers[nom]
    ny = [(n, p, y) for n, (p, y) in markers.items() if n > nom]
    ny.sort(key=lambda z: (z[1], z[2]))
    if ny:
        nnext, p_end, y_end = ny[0]
    else:
        p_end = end_page if end_page else pages[-1]
        y_end = None
    all_pages = page_meta['pages']
    p_start = start[0]
    y_start = start[1]
    if p_start not in all_pages or p_end not in all_pages:
        raise ValueError('halaman tiada dalam paper')
    segs = []
    for p in all_pages:
        if p < p_start or p > p_end:
            continue
        # baca imej
        rel = f'{fol}/p{p:02d}.jpg'
        gray = load_gray(rel)
        h, w = gray.shape
        ctop, cbot = page_meta[p]
        if p == p_start:
            ya = y_start - 4
        else:
            ya = ctop
        if p == p_end and y_end is not None:
            yb = y_end - 6
        elif p == p_end:
            yb = cbot
        else:
            yb = cbot
        if p == p_start and p == p_end:
            ya = y_start - 4
            yb = (y_end - 6) if y_end is not None else cbot
        ya = max(ya, 0); yb = min(yb, h)
        if p == p_start and y_start > ctop + 5:
            ya = max(ya, ctop)
        if p == p_end and y_end is not None and y_end < cbot:
            yb = min(yb, cbot)
        bb = ink_bbox(gray, ya, yb)
        if bb is None:
            continue
        c0, r0, c1, r1 = bb
        segs.append((rel, (c0, r0, c1, r1), p))
    if not segs:
        return None
    # bina kanvas
    imgs = []
    for rel, bb, p in segs:
        im = Image.open(img_path(rel)).crop(bb)
        imgs.append(im)
    cw = max(im.width for im in imgs)
    ch = sum(im.height for im in imgs) + CFG['sep_halaman'] * (len(imgs) - 1)
    margin = int(round(CFG['margin_frac'] * cw))
    margin = max(CFG['margin_min'], min(CFG['margin_max'], margin))
    W0 = cw + 2 * margin
    H0 = ch + 2 * margin
    # upscale imej kecil/pendek supaya kekal jelas pada skrin telefon
    faktor = max(CFG['upscale_min_lebar'] / W0, CFG['upscale_min_tinggi'] / H0)
    if faktor < CFG['upscale_min_faktor']:
        faktor = 1.0
    else:
        faktor = min(faktor, CFG['upscale_maks_faktor'])
    if faktor > 1.0:
        imgs = [im.resize((max(1, int(round(im.width * faktor))),
                           max(1, int(round(im.height * faktor)))),
                          Image.Resampling.LANCZOS) for im in imgs]
        if CFG['upscale_unsharp']:
            imgs = [im.filter(ImageFilter.UnsharpMask(
                radius=CFG['unsharp_radius'], percent=CFG['unsharp_percent'],
                threshold=CFG['unsharp_threshold'])) for im in imgs]
        sep = int(round(CFG['sep_halaman'] * faktor))
        cw = max(im.width for im in imgs)
        ch = sum(im.height for im in imgs) + sep * (len(imgs) - 1)
        margin = int(round(CFG['margin_frac'] * cw))
        margin = max(CFG['margin_min'], min(CFG['margin_max'], margin))
    else:
        sep = CFG['sep_halaman']
    W = cw + 2 * margin
    H = ch + 2 * margin
    canvas = Image.new('RGB', (W, H), 'white')
    y = margin
    for im in imgs:
        canvas.paste(im, (margin + (cw - im.width) // 2, y))
        y += im.height + sep
    info = {'lebar': W, 'tinggi': H, 'segmen': [(s[2], s[1]) for s in segs],
            'margin': margin, 'skala': round(faktor, 3),
            'lebar_asal': W0, 'tinggi_asal': H0}
    if out_fp:
        os.makedirs(os.path.dirname(out_fp), exist_ok=True)
        canvas.save(out_fp, quality=CFG['kualiti'])
    return canvas, info
