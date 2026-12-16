#!/usr/bin/env python3
"""OCR lapisan kedua — PP-OCRv5 mobile (jalankan dengan .venv-ocr/bin/python).

    .venv-ocr/bin/python alat/umum/ocr_kedua.py --kertas 'MPSM JOHOR-2024'
    .venv-ocr/bin/python alat/umum/ocr_kedua.py --fail spmpaper/.../p02.jpg
    .venv-ocr/bin/python alat/umum/ocr_kedua.py --semua
    .venv-ocr/bin/python alat/umum/ocr_kedua.py --fail ... --paksa

Trigger: baris l2-check.csv dengan cadangan == 'ppocr_v5_atau_render' (A lulus, B gagal).
Input imej: hasil L2 (kerja/umum/bersih/<rel>) jika ada, jika tidak bank/imej/<rel>.
Output: kerja/ocr-v5/<sumber>/soalan/<stem>/p-NNNN.txt (baris teks, satu baris satu kotak)
Log: kerja/umum/ocr-v5.csv — disimpan selepas setiap halaman (kunci + atomik).
Resume: lulus=1 + fail teks wujud dan tidak lebih lama daripada input -> langkau.
--paksa hanya untuk sasaran --fail yang dipilih.
"""
import argparse
import csv
import io
import os
import re
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import metrik

AKAR = os.environ.get(
    'SMARTBANK_AKAR',
    os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
CFG = {
    'imej_dir': os.environ.get('IMEJ_DIR', os.path.join(AKAR, 'bank/imej')),
    'bersih_dir': os.environ.get('L3_BERSIH_DIR', os.path.join(AKAR, 'kerja/umum/bersih')),
    'l2check': os.environ.get('L2C_KELUAR', os.path.join(AKAR, 'kerja/umum/l2-check.csv')),
    'keluar_dir': os.environ.get('OCR2_KELUAR_DIR', os.path.join(AKAR, 'kerja/ocr-v5')),
    'log': os.environ.get('OCR2_LOG', os.path.join(AKAR, 'kerja/umum/ocr-v5.csv')),
    'cadangan': os.environ.get('OCR2_CADANGAN', 'ppocr_v5_atau_render'),
    't_yakin': float(os.environ.get('OCR2_T_YAKIN', '0.80')),
    'min_baris': int(os.environ.get('OCR2_MIN_BARIS', '1')),
    'cpu_threads': int(os.environ.get('OCR2_CPU_THREADS', '4')),
    'det_model': os.environ.get('OCR2_DET', 'PP-OCRv5_mobile_det'),
    'rec_model': os.environ.get('OCR2_REC', 'en_PP-OCRv5_mobile_rec'),
}
LAJUR = ['fail', 'baris', 'purata_yakin', 'lulus', 'masa', 'laluan', 'nota']


def pilih(args, l2):
    if args.fail:
        return [x.replace('bank/imej/', '').lstrip('/') for x in args.fail]
    calon = [r['fail'] for r in l2
             if r.get('lulus') != '1' and r.get('cadangan') == CFG['cadangan']]
    if args.kertas:
        calon = [x for x in calon if args.kertas in x]
    elif not args.semua:
        raise SystemExit('pilih --fail, --kertas atau --semua')
    return sorted(set(calon))


def imej_masuk(rel):
    for akar in (CFG['bersih_dir'], CFG['imej_dir']):
        p = os.path.join(akar, rel)
        if os.path.exists(p):
            return p
    return None


def keluar_teks(rel):
    # struktur: <sumber>/<stem>/pNN.jpg
    sumber, stem, fail_hal = rel.split('/', 2)
    hal = int(re.sub(r'\D', '', os.path.splitext(os.path.basename(fail_hal))[0]) or 0)
    return os.path.join(CFG['keluar_dir'], sumber, 'soalan', stem, f'p-{hal:04d}.txt')


def baca_log():
    if not os.path.exists(CFG['log']):
        return []
    with open(CFG['log'], newline='', encoding='utf-8') as f:
        lama = [r for r in csv.DictReader(f) if r.get('fail')]
    for r in lama:
        # fail lama (sebelum lajur lulus): anggap lulus jika yakin cukup
        if not str(r.get('lulus', '')).strip():
            try:
                r['lulus'] = int(float(r.get('purata_yakin') or 0) >= CFG['t_yakin'])
            except ValueError:
                r['lulus'] = 0
    return lama


def simpan_baris(baris):
    """Gabung satu baris ke log di bawah kunci fail, tulis atomik."""
    k = metrik.kunci_fail(CFG['log'])
    try:
        lama = baca_log()
        kunci = {b['fail'] for b in baris}
        semua = [r for r in lama if r['fail'] not in kunci] + baris
        buf = io.StringIO()
        w = csv.DictWriter(buf, fieldnames=LAJUR)
        w.writeheader()
        for r in semua:
            w.writerow({k2: r.get(k2, '') for k2 in LAJUR})
        metrik.tulis_atomik(CFG['log'], buf.getvalue())
    finally:
        k.close()


def siap_skip(rel, log_map, paksa):
    if paksa:
        return False
    r = log_map.get(rel)
    if not r or str(r.get('lulus', '')).strip() != '1':
        return False
    teks = keluar_teks(rel)
    if not os.path.exists(teks) or os.path.getsize(teks) == 0:
        return False
    masuk = imej_masuk(rel)
    if masuk and os.path.getmtime(teks) < os.path.getmtime(masuk):
        return False
    return True


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--fail', action='append', default=[])
    ap.add_argument('--kertas', default='')
    ap.add_argument('--semua', action='store_true')
    ap.add_argument('--paksa', action='store_true')
    args = ap.parse_args()
    if args.paksa and not args.fail:
        raise SystemExit('--paksa hanya dibenarkan dengan --fail tersenarai')
    print('PP-OCRv5 CFG:', {k: CFG[k] for k in ('imej_dir', 'bersih_dir', 'keluar_dir',
                                                'log', 'cpu_threads', 'det_model', 'rec_model',
                                                't_yakin', 'min_baris')},
          flush=True)
    l2 = []
    if os.path.exists(CFG['l2check']):
        with open(CFG['l2check'], newline='', encoding='utf-8') as f:
            l2 = list(csv.DictReader(f))
    senarai = pilih(args, l2)
    log_map = {r['fail']: r for r in baca_log()}
    perlu = [rel for rel in senarai if not siap_skip(rel, log_map, args.paksa)]
    print(f'halaman dipilih={len(senarai)} perlu={len(perlu)} '
          f'skip={len(senarai) - len(perlu)}', flush=True)
    if not perlu:
        print('tiada halaman untuk OCR kedua')
        return
    from paddleocr import PaddleOCR
    ocr = PaddleOCR(lang='en', ocr_version='PP-OCRv5',
                    text_detection_model_name=CFG['det_model'],
                    text_recognition_model_name=CFG['rec_model'],
                    use_doc_orientation_classify=False, use_doc_unwarping=False,
                    use_textline_orientation=False, enable_mkldnn=False,
                    text_recognition_batch_size=1, cpu_threads=CFG['cpu_threads'])
    siap = 0
    for i, rel in enumerate(perlu, 1):
        masuk = imej_masuk(rel)
        if not masuk:
            baris = {'fail': rel, 'baris': 0, 'purata_yakin': '', 'lulus': 0,
                     'masa': 0, 'laluan': '', 'nota': 'imej_tiada'}
            simpan_baris([baris])
            print(f'  [{i}/{len(perlu)}] {rel}: imej tiada', flush=True)
            continue
        mula = time.time()
        try:
            keputusan = list(ocr.predict(masuk))
        except Exception as e:
            baris = {'fail': rel, 'baris': 0, 'purata_yakin': '', 'lulus': 0,
                     'masa': '', 'laluan': masuk, 'nota': ('gagal: ' + str(e))[-160:]}
            simpan_baris([baris])
            print(f'  [{i}/{len(perlu)}] {rel}: GAGAL {str(e)[-100:]}', flush=True)
            continue
        teks, skor = [], []
        for res in keputusan:
            for tx, sc in zip(res.get('rec_texts') or [], res.get('rec_scores') or []):
                teks.append(str(tx))
                skor.append(float(sc))
        keluar = keluar_teks(rel)
        purata = round(sum(skor) / len(skor), 3) if skor else 0.0
        lulus = int(len(teks) >= CFG['min_baris'] and purata >= CFG['t_yakin'])
        nota = '' if lulus else f'yakin_rendah:{purata}<{CFG["t_yakin"]}'
        if lulus:
            try:
                metrik.tulis_atomik(keluar, '\n'.join(teks) + '\n')
                if not os.path.exists(keluar) or os.path.getsize(keluar) == 0:
                    lulus = 0
                    nota = 'tulis_teks_gagal'
            except Exception as e:
                lulus = 0
                nota = ('tulis_teks_gagal: ' + str(e))[-160:]
        baris = {'fail': rel, 'baris': len(teks), 'purata_yakin': purata,
                 'lulus': lulus, 'masa': round(time.time() - mula, 1),
                 'laluan': masuk, 'nota': nota}
        simpan_baris([baris])
        siap += 1
        print(f'  [{i}/{len(perlu)}] {rel}: {len(teks)} baris, yakin {purata}, '
              f'lulus={lulus}, {time.time()-mula:.1f}s -> '
              f'{keluar if lulus else "-"}', flush=True)
    print('siap:', CFG['log'], siap, 'halaman diproses')


if __name__ == '__main__':
    main()
