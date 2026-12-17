#!/usr/bin/env python3
"""Crop skema subjektif; halaman penuh + semak_manusia jika sempadan ragu.

    python3 alat/umum/skema_subjektif.py --kertas 1728 --keluar-dir /tmp/opencode/skema
    python3 alat/umum/skema_subjektif.py --semua

Nombor soalan hanya diterima sebagai token pertama satu baris di lajur kiri
OCR TSV. Kod K1/P1/N1 tidak menjadi sauh. Sempadan penamat dicari dalam semua
sauh skema, bukan hanya nombor unit yang dieksport. Tiada model dan imej asal
tidak diubah. Log: kerja/umum/skema-subjektif.csv.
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
import metrik

AKAR = metrik.AKAR
CFG = {
    'unit_csv': os.environ.get('SKEMA_UNIT_CSV', 'bank/unit-guna.csv'),
    'pasangan_csv': os.environ.get('SKEMA_PASANGAN_CSV', 'kerja/pasangan.csv'),
    'manual_csv': os.environ.get('SKEMA_MANUAL_CSV', 'kerja/pasangan-manual.csv'),
    'corpus_dir': os.environ.get('SKEMA_CORPUS_DIR', 'corpus'),
    'keluar_dir': os.environ.get('SKEMA_KELUAR_DIR', 'bank/skema-subjektif'),
    'log': os.environ.get('SKEMA_LOG', 'kerja/umum/skema-subjektif.csv'),
    'tmp_dir': os.environ.get('SKEMA_TMP_DIR', '/tmp/opencode'),
    'skala': int(os.environ.get('SKEMA_SKALA', '1800')),
    'kualiti': int(os.environ.get('SKEMA_KUALITI', '90')),
    'lajur_kiri': float(os.environ.get('SKEMA_LAJUR_KIRI', '0.25')),
    'pinggir_y': float(os.environ.get('SKEMA_PINGGIR_Y', '0.08')),
    'pad': int(os.environ.get('SKEMA_PAD', '12')),
    'psm': os.environ.get('SKEMA_PSM', '6'),
}
LAJUR = ['unit_id', 'kertas', 'skema', 'keluar', 'status', 'kaedah',
         'halaman', 'nota']
NOMBOR_RE = re.compile(r'^(\d{1,2})(?:[.)]|\([a-z]\))?$', re.I)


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


def jalankan(cmd):
    env = dict(os.environ, OMP_THREAD_LIMIT='1')
    return subprocess.run(cmd, capture_output=True, text=True, env=env)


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


def peta_pasangan():
    manual = {r['kertas']: r['skema'] for r in baca_csv(CFG['manual_csv'])
              if r.get('kertas') and r.get('skema')}
    auto = {}
    for r in baca_csv(CFG['pasangan_csv']):
        if r.get('status') == 'auto' and r.get('kertas') not in auto:
            auto[r['kertas']] = r['skema']
    auto.update(manual)
    return auto


def render_skema(pdf, tmp):
    prefix = os.path.join(tmp, 'halaman')
    r = jalankan(['pdftoppm', '-scale-to', str(CFG['skala']), '-jpeg', pdf, prefix])
    if r.returncode:
        raise RuntimeError('pdftoppm: ' + (r.stderr or '')[-160:])
    pages = []
    for nama in os.listdir(tmp):
        m = re.fullmatch(r'halaman-(\d+)\.jpg', nama)
        if m:
            pages.append((int(m.group(1)), os.path.join(tmp, nama)))
    pages.sort()
    if not pages:
        raise RuntimeError('pdftoppm: tiada halaman')
    return pages


def sauh_halaman(pages):
    """Calon nombor soalan di lajur kiri, dalam susunan bacaan."""
    hasil = []
    for no_hal, fp in pages:
        r = jalankan(['tesseract', fp, 'stdout', '--psm', CFG['psm'], 'tsv'])
        dim = jalankan(['magick', fp, '-format', '%w %h', 'info:']).stdout.split()
        if r.returncode or len(dim) != 2:
            continue
        lebar, tinggi = map(int, dim)
        baris_dilihat = set()
        for baris in r.stdout.splitlines()[1:]:
            p = baris.split('\t')
            if len(p) < 12 or p[0] != '5' or not p[11].strip():
                continue
            baris_id = tuple(p[2:5])
            if baris_id in baris_dilihat:
                continue
            baris_dilihat.add(baris_id)
            m = NOMBOR_RE.fullmatch(p[11].strip())
            if not m:
                continue
            try:
                x, y = int(p[6]), int(p[7])
            except ValueError:
                continue
            if (x <= lebar * CFG['lajur_kiri'] and
                    tinggi * CFG['pinggir_y'] <= y <= tinggi * (1 - CFG['pinggir_y'])):
                hasil.append({'no': int(m.group(1)), 'hal': no_hal, 'x': x, 'y': y})
    return sorted(hasil, key=lambda a: (a['hal'], a['y'], a['x']))


def pilih_sauh(calon, nombor):
    """Satu jujukan menaik; nombor tercicir tidak memutuskan jujukan berikut."""
    dipilih, sebelum = {}, (0, 0, 0)
    for no in nombor:
        for a in calon:
            kunci = (a['hal'], a['y'], a['x'])
            if a['no'] == no and kunci > sebelum:
                dipilih[no] = a
                sebelum = kunci
                break
    return dipilih


def crop_unit(no, dipilih, pages):
    """Pulangkan (segmen, kaedah, nota); y1=None bermakna hingga bawah."""
    semua_hal = [h for h, _ in pages]
    peta = dict(pages)
    a = dipilih.get(no)
    seterus = dipilih.get(no + 1)
    sebelum = next((dipilih[n] for n in sorted(dipilih, reverse=True) if n < no), None)
    berikut = next((dipilih[n] for n in sorted(dipilih) if n > no), None)

    def penuh(h0, h1):
        return [(peta[h], 0, None) for h in semua_hal if h0 <= h <= h1]

    if a is None:
        h0 = sebelum['hal'] if sebelum else semua_hal[0]
        h1 = berikut['hal'] if berikut else semua_hal[-1]
        return penuh(h0, h1), 'halaman_penuh', 'sauh_soalan_hilang'

    h0, y0 = a['hal'], max(0, a['y'] - CFG['pad'])
    h1 = berikut['hal'] if berikut else semua_hal[-1]
    if berikut is not None and seterus is None:
        return penuh(h0, h1), 'halaman_penuh', 'sauh_seterusnya_hilang'

    seg = []
    for h in semua_hal:
        if not h0 <= h <= h1:
            continue
        atas = y0 if h == h0 else 0
        bawah = seterus['y'] if seterus and h == h1 else None
        if bawah is not None and bawah <= atas:
            return penuh(h0, h1), 'halaman_penuh', 'sempadan_y_ragu'
        seg.append((peta[h], atas, bawah))
    return seg, 'crop', ''


def tulis_imej(segmen, keluar, tmp):
    if not segmen:
        raise RuntimeError('segmen kosong')
    keping = []
    for i, (src, y0, y1) in enumerate(segmen):
        dim = jalankan(['magick', src, '-format', '%w %h', 'info:']).stdout.split()
        if len(dim) != 2:
            raise RuntimeError('magick identify gagal')
        w, h = map(int, dim)
        y0 = max(0, min(y0, h - 1))
        tinggi = h - y0 if y1 is None else max(1, min(y1, h) - y0)
        dst = os.path.join(tmp, f'keping-{i}.jpg')
        r = jalankan(['magick', src, '-crop', f'{w}x{tinggi}+0+{y0}', '+repage',
                      '-quality', str(CFG['kualiti']), dst])
        if r.returncode:
            raise RuntimeError('magick crop: ' + (r.stderr or '')[-160:])
        keping.append(dst)
    os.makedirs(os.path.dirname(keluar), exist_ok=True)
    sementara = keluar + f'.tmp-{os.getpid()}.jpg'
    cmd = ['magick', *keping]
    if len(keping) > 1:
        cmd.append('-append')
    cmd += ['-strip', '-quality', str(CFG['kualiti']), sementara]
    r = jalankan(cmd)
    if r.returncode or not os.path.exists(sementara) or os.path.getsize(sementara) == 0:
        raise RuntimeError('magick cantum: ' + (r.stderr or '')[-160:])
    os.replace(sementara, keluar)


def baris_asas(row):
    return {'unit_id': row['unit_id'], 'kertas': row['kertas'], 'skema': '',
            'keluar': '', 'status': 'semak_manusia', 'kaedah': 'tiada',
            'halaman': '', 'nota': ''}


def proses_kertas(rows, pasangan, indeks):
    sumber, nama = rows[0]['kertas'].split('/', 1)
    skema = pasangan.get(nama, '')
    if not skema:
        return [dict(baris_asas(r), nota='pasangan_tiada_atau_ragu') for r in rows]
    pdf = indeks.get((sumber, skema))
    if not pdf:
        return [dict(baris_asas(r), skema=skema, nota='pdf_skema_tiada') for r in rows]

    nombor = sorted({int(r['unit_id'].rsplit('#', 1)[-1]) for r in rows})
    by_no = {int(r['unit_id'].rsplit('#', 1)[-1]): r for r in rows}
    stem = os.path.splitext(nama)[0]
    hasil = []
    tmp_root = laluan(CFG['tmp_dir'])
    os.makedirs(tmp_root, exist_ok=True)
    tmp = tempfile.mkdtemp(prefix='skema-', dir=tmp_root)
    try:
        pages = render_skema(pdf, tmp)
        calon = sauh_halaman(pages)
        maks = max(nombor + [a['no'] for a in calon]) if calon else max(nombor)
        dipilih = pilih_sauh(calon, range(1, maks + 1))
        for no in nombor:
            row = by_no[no]
            try:
                segmen, kaedah, nota = crop_unit(no, dipilih, pages)
                keluar = os.path.join(laluan(CFG['keluar_dir']), sumber, stem,
                                      nama_fail(row['unit_id']))
                tulis_imej(segmen, keluar, tmp)
                digunakan = {fp for fp, _, _ in segmen}
                b = dict(baris_asas(row), skema=skema,
                         keluar=os.path.relpath(keluar, AKAR),
                         status='ok' if kaedah == 'crop' else 'semak_manusia',
                         kaedah=kaedah,
                         halaman=','.join(str(h) for h, fp in pages if fp in digunakan),
                         nota=nota)
            except Exception as e:
                b = dict(baris_asas(row), skema=skema, status='gagal',
                         nota=str(e)[-180:])
            hasil.append(b)
    except Exception as e:
        hasil = [dict(baris_asas(r), skema=skema, status='gagal',
                      nota=str(e)[-180:]) for r in rows]
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    return hasil


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--semua', action='store_true')
    ap.add_argument('--kertas', default='')
    ap.add_argument('--unit', action='append', default=[])
    ap.add_argument('--had', type=int, default=0)
    ap.add_argument('--paksa', action='store_true')
    for k in CFG:
        ap.add_argument('--' + k.replace('_', '-'), dest='cfg_' + k)
    args = ap.parse_args()
    for k in CFG:
        v = getattr(args, 'cfg_' + k)
        if v is not None:
            CFG[k] = type(CFG[k])(v)
    if (not 0 < CFG['lajur_kiri'] <= 1 or not 0 <= CFG['pinggir_y'] < 0.5 or
            CFG['pad'] < 0 or CFG['skala'] < 100 or
            not 1 <= CFG['kualiti'] <= 100 or args.had < 0):
        ap.error('semak nilai CFG dan --had')
    print('SKEMA CFG:', CFG, flush=True)

    rows = [r for r in baca_csv(CFG['unit_csv']) if r.get('jenis') == 'subjektif']
    if args.unit:
        pilih = set(args.unit)
        rows = [r for r in rows if r['unit_id'] in pilih]
    elif args.kertas:
        rows = [r for r in rows if args.kertas in r['kertas']]
    elif not args.semua:
        raise SystemExit('pilih --unit, --kertas atau --semua')
    if args.had:
        rows = rows[:args.had]
    lama = {r['unit_id']: r for r in baca_csv(CFG['log'])}
    if not args.paksa:
        rows = [r for r in rows if not (
            lama.get(r['unit_id'], {}).get('keluar') and
            os.path.isfile(laluan(lama[r['unit_id']]['keluar'])))]
    kumpulan = {}
    for r in rows:
        kumpulan.setdefault(r['kertas'], []).append(r)

    pasangan, indeks = peta_pasangan(), indeks_skema()
    hasil = []
    for i, (_, krows) in enumerate(sorted(kumpulan.items()), 1):
        baru = proses_kertas(krows, pasangan, indeks)
        hasil.extend(baru)
        print(f'[{i}/{len(kumpulan)}] {krows[0]["kertas"]}: '
              f'{sum(b["status"] == "ok" for b in baru)}/{len(baru)} crop', flush=True)
    if hasil:
        metrik.tambah_log(CFG['log'], hasil, LAJUR, kunci='unit_id')
    print('siap:', len(hasil), 'unit ->', CFG['log'], flush=True)


if __name__ == '__main__':
    main()
