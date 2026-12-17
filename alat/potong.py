#!/usr/bin/env python3
"""Lapis akhir ingest: potong setiap unit jadi imej + siapkan bank untuk web.

    python3 potong.py                 # semua unit dalam bab.csv
    python3 potong.py --kertas Kedah  # tapis nama fail

Keluaran:
  bank/imej/<sumber>/<stem>/p<NN>.jpg   imej halaman unit (1200px, JPEG q65)
  bank/unit.csv                          baris bank sedia dimasukkan ke DB
Resumable: unit yang folder imejnya sudah ada dilangkau.
"""
import argparse
import csv
import os
import re
import shutil
import subprocess

import agih
import sys as _sys
_sys.path.insert(0, f'{agih.ALAT}/umum')
import panel  # noqa: E402

BANK = f'{os.path.dirname(agih.KERJA)}/bank'
LEBAR = 1200
KUALITI = 65
LAJUR = ['unit_id', 'kertas', 'jenis', 'bab_utama', 'bab_sampingan', 'markah',
         'keyakinan', 'status', 'jawapan', 'imej', 'atribusi', 'kongsi', 'bercampur']
KUNCI = f'{agih.KERJA}/kunci.csv'


def muat_kunci():
    """(nama kertas, no soalan) -> huruf jawapan objektif, dari kerja/kunci.csv."""
    peta = {}
    if not os.path.exists(KUNCI):
        return peta
    with open(KUNCI, newline='', encoding='utf-8') as f:
        for r in csv.DictReader(f):
            try:
                peta[(r['kertas'], int(r['soalan']))] = r['huruf']
            except (KeyError, ValueError):
                continue
    return peta


def nama_folder(unit_id):
    return re.sub(r'[^A-Za-z0-9#-]+', '-', unit_id).strip('-')


def halaman_senarai(medan):
    if not medan:
        return []
    if '-' in medan:
        a, b = medan.split('-', 1)
        return list(range(int(a), int(b) + 1))
    return [int(medan)]


def potong_kertas(kertas, rows):
    src, nama = kertas.split('/', 1)
    stem = os.path.splitext(nama)[0]
    pdf = f'{agih.CORPUS}/{src}/soalan/{nama}'
    if not os.path.exists(pdf):
        agih.log(f'  tiada PDF: {pdf}')
        return []

    semua_hal = sorted({h for r in rows for h in halaman_senarai(r['halaman'])})
    if not semua_hal:
        # Fail "Erata"/peraturan tanpa halaman sebenar — bukan kertas, langkau.
        agih.log(f'  {stem}: tiada halaman sah — {len(rows)} unit dilangkau')
        return []
    tmp = f'/tmp/potong-{os.getpid()}-{abs(hash(stem)) % 10000}'
    os.makedirs(tmp, exist_ok=True)
    mula, akhir = semua_hal[0], semua_hal[-1]
    cmd = ['pdftoppm', '-jpeg', '-jpegopt', f'quality={KUALITI}',
           '-scale-to', str(LEBAR), '-f', str(mula), '-l', str(akhir), pdf,
           f'{tmp}/p']
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode:
        agih.log(f'  pdftoppm gagal {stem}: {r.stderr[-120:]}')
        shutil.rmtree(tmp, ignore_errors=True)
        return []

    # pdftoppm menamakan ikut nombor halaman sebenar (p-05.jpg), bukan 0..n
    fail = {}
    for f in os.listdir(tmp):
        m = re.match(r'p-0*(\d+)\.jpg$', f)
        if m:
            fail[int(m.group(1))] = f'{tmp}/{f}'

    # satu halaman disimpan sekali sahaja; unit merujuk fail halaman yang sama
    folder = f'{BANK}/imej/{src}/{stem}'
    os.makedirs(folder, exist_ok=True)
    simpan = {}
    for h, asal in fail.items():
        tujuan = f'{folder}/p{h:02d}.jpg'
        k, _ = panel.kesan(asal)
        if k > 1:
            # Halaman mengandungi beberapa salinan sisi-demi-sisi: render
            # semula pada resolusi lebih tinggi dan kupas satu panel sahaja.
            prefix = f'{tmp}/hi-{h}'
            cmd = ['pdftoppm', '-jpeg', '-jpegopt', f'quality={KUALITI}',
                   '-scale-to', str(LEBAR * k), '-f', str(h), '-l', str(h),
                   pdf, prefix]
            r = subprocess.run(cmd, capture_output=True, text=True)
            calon = [f'{tmp}/{f}' for f in os.listdir(tmp)
                     if f.startswith(f'hi-{h}-') and f.lower().endswith('.jpg')]
            if r.returncode == 0 and calon:
                k2, _ = panel.kesan(calon[0])
                if k2 > 1:
                    panel.kupas(calon[0], tujuan, k=k2, lebar_maks=LEBAR,
                                kualiti=KUALITI)
                    agih.log(f'  {stem}: halaman {h} {k2}-panel dikupas')
                    simpan[h] = os.path.relpath(tujuan, BANK)
                    continue
            agih.log(f'  {stem}: halaman {h} panel gagal dikupas, guna asal')
        if not os.path.exists(tujuan) or os.path.getsize(tujuan) != os.path.getsize(asal):
            shutil.copyfile(asal, tujuan)
        simpan[h] = os.path.relpath(tujuan, BANK)

    bank_baris = []
    kunci = muat_kunci()
    for row in rows:
        hal = halaman_senarai(row['halaman'])
        imej = [simpan[h] for h in hal if h in simpan]
        jawapan = row['jawapan']
        no = row['unit_id'].rsplit('#', 1)[-1]
        if row['jenis'] == 'objektif' and no.isdigit():
            jawapan = kunci.get((nama, int(no)), jawapan)
        bank_baris.append([
            row['unit_id'], row['kertas'], row['jenis'], row['bab_utama'],
            row['bab_sampingan'], row['markah'], row['keyakinan'],
            row['status'], jawapan, ';'.join(imej),
            f'{src}/{nama}', row.get('kongsi', ''), row.get('bercampur', '')])
    shutil.rmtree(tmp, ignore_errors=True)
    agih.log(f'  {stem}: {len(bank_baris)} unit dipotong')
    return bank_baris


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--kertas', default='')
    ap.add_argument('--bab', default=os.environ.get('POTONG_BAB', f'{agih.KERJA}/bab.csv'),
                    help='sumber label bab (lalai kerja/bab.csv, boleh kerja/bab-v3.csv)')
    args = ap.parse_args()

    masuk = args.bab
    if not os.path.exists(masuk):
        agih.log(f'{masuk} tiada — jalankan "agih.py bab" dahulu')
        return
    with open(masuk, newline='', encoding='utf-8') as f:
        rows = list(csv.DictReader(f))
    if args.kertas:
        rows = [r for r in rows if args.kertas in r['kertas']]

    kertas = {}
    for r in rows:
        kertas.setdefault(r['kertas'], []).append(r)

    semua = []
    for nama, unit_rows in sorted(kertas.items()):
        semua.extend(potong_kertas(nama, unit_rows))

    os.makedirs(BANK, exist_ok=True)
    keluar = f'{BANK}/unit.csv'
    lama = {}
    if os.path.exists(keluar):
        # Hanya unit yang masih ada dalam bab.csv (bukan pendua/junk) kekal;
        # unit kertas yang PDF-nya sudah dipindah/hilang turut dibuang.
        sah = {r['unit_id'] for r in rows}
        with open(keluar, newline='', encoding='utf-8') as f:
            lama = {r['unit_id']: r for r in csv.DictReader(f) if r['unit_id'] in sah}
    for b in semua:
        lama[b[0]] = dict(zip(LAJUR, b))
    with open(keluar, 'w', newline='', encoding='utf-8') as f:
        w = csv.DictWriter(f, fieldnames=LAJUR)
        w.writeheader()
        w.writerows(lama.values())
    agih.log(f'potong: {len(semua)} unit kali ini, {len(lama)} unit dalam bank '
             f'-> {keluar}')


if __name__ == '__main__':
    main()
