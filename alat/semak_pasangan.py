#!/usr/bin/env python3
"""semak_pasangan.py — model percuma sahkan pasangan soalan<->skema yang ragu.

Tajuk skema kadang generik ("PERATURAN PEMARKAHAN MATEMATIK K2") sehingga
padanan teks tak boleh mengesahkannya. Skrip ini hantar **isi** kedua-dua fail
ke model dan minta ia bandingkan nombor soalan/nilai jawapan.

Guna:
  python3 semak_pasangan.py                 # semua baris status != auto
  python3 semak_pasangan.py --kertas 1924
  SEMAK_MODEL=opencode/deepseek-v4-flash-free python3 semak_pasangan.py
"""
import argparse
import csv
import json
import os
import re
import subprocess
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import agih
import pasang as P

MODEL = os.environ.get('SEMAK_MODEL', 'opencode/deepseek-v4.1-flash-free')
AKSARA = int(os.environ.get('SEMAK_AKSARA', '1400'))
HALAMAN = int(os.environ.get('SEMAK_HALAMAN', '2'))


def teks(src, sub, stem, mula=0, hujung=0):
    d = f'{agih.KERJA}/ocr/{src}/{sub}/{stem}'
    if not os.path.isdir(d):
        return ''
    fail = sorted(f for f in os.listdir(d) if f.endswith('.txt'))
    pilih = fail[mula:mula + HALAMAN] if mula else fail[:HALAMAN]
    if hujung:
        pilih = pilih + fail[-hujung:]
    keluar = []
    for f in pilih:
        with open(f'{d}/{f}', encoding='utf-8', errors='ignore') as fh:
            keluar.append(fh.read())
    return re.sub(r'\s+', ' ', '\n'.join(keluar)).strip()[:AKSARA]


def prompt(nama_kertas, t_kertas, nama_skema, t_skema):
    return f"""Engkau pemeriksa arkib kertas SPM Matematik.
Tugas: tentukan sama ada fail SKEMA ini memang skema untuk KERTAS SOALAN ini.
Bukti mesti dari isi, bukan nama fail (nama kedua-duanya generik).

KERTAS SOALAN ({nama_kertas}):
{t_kertas}

SKEMA ({nama_skema}):
{t_skema}

Cara periksa:
1. Bilangan/nombor soalan dalam kertas vs baris jawapan dalam skema.
2. Nilai/hasil dalam jawapan skema mesti berasal dari nombor dalam soalan.
3. K1 = jawapan objektif (A/B/C/D), K2 = kerja kira bertanda markah.
Balas JSON sahaja:
{{"sama": true, "keyakinan": 0.0-1.0, "sebab": "<=20 patah perkataan"}}
"""


def panggil(teks):
    try:
        r = subprocess.run(['opencode', 'run', '-m', MODEL, '--archived', teks],
                           capture_output=True, text=True, timeout=600)
    except subprocess.TimeoutExpired:
        return None, 'timeout'
    if r.returncode:
        return None, (r.stderr or r.stdout or 'gagal')[-200:]
    return r.stdout, ''


def ambil_json(teks):
    for m in re.finditer(r'\{', teks or ''):
        dalam = 0
        for i in range(m.start(), len(teks)):
            dalam += teks[i] == '{'
            dalam -= teks[i] == '}'
            if dalam == 0:
                try:
                    return json.loads(teks[m.start():i + 1])
                except Exception:
                    break
    return {}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--kertas', default='')
    args = ap.parse_args()

    baris = [r for r in csv.DictReader(open(f'{agih.KERJA}/pasangan.csv', encoding='utf-8'))
             if r['status'] != 'auto' and args.kertas in r['kertas']]
    print(f'{len(baris)} pasangan perlu disemak (model {MODEL})')
    keluar = []
    for r in baris:
        kertas, skema = r['kertas'], r['skema']
        src_k = next((s for s, f in P.senarai('soalan') if f == kertas), 'edu')
        src_s = next((s for s, f in P.senarai('skema') if f == skema), 'edu')
        tk = teks(src_k, 'soalan', os.path.splitext(kertas)[0])
        # K1: skema = jadual jawapan, biasanya halaman terakhir
        # Skema: muka depan (tajuk/tahun) + halaman akhir (kunci jawapan).
        ts = teks(src_s, 'skema', os.path.splitext(skema)[0], mula=0, hujung=2)
        jawab, ralat = panggil(prompt(kertas, tk, skema, ts))
        d = ambil_json(jawab)
        if ralat or not d:
            print(f'  GAGAL {kertas} <- {skema}: {ralat[:80]}')
            continue
        print(f"  {kertas[:30]:<30} <- {skema[:36]:<36} sama={d.get('sama')} "
              f"yakin={d.get('keyakinan')} :: {str(d.get('sebab'))[:70]}")
        keluar.append({'kertas': kertas, 'skema': skema, **d})
    if keluar:
        with open(f'{agih.KERJA}/semak-pasangan.json', 'w', encoding='utf-8') as f:
            json.dump(keluar, f, ensure_ascii=False, indent=1)
        print(f'-> {agih.KERJA}/semak-pasangan.json')


if __name__ == '__main__':
    main()
