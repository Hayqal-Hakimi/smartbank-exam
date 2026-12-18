#!/usr/bin/env python3
"""
agih.py — OCR korpus + cadang sempadan soalan + cadang bab (SOP baris 69-70).

Guna:
  python3 agih.py semua                # OCR -> sempadan -> bab, ikut manifest corpus
  python3 agih.py ocr --max-kertas 2   # uji OCR sahaja
  python3 agih.py sempadan             # bina semula kerja/boundary.csv dari teks OCR
  python3 agih.py bab                  # bina semula kerja/bab.csv dari boundary.csv

Semua tulisan di bawah KERJA. Corpus PDF tidak pernah diubah. Resume: halaman yang
sudah ada .txt (bukan kosong) dilangkau, jadi berhenti/ulang tidak merosakkan apa-apa.
"""
import argparse
import csv
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
from concurrent.futures import ProcessPoolExecutor, as_completed

AKAR = os.environ.get(
    'SMARTBANK_ROOT', os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
CORPUS = f'{AKAR}/corpus'
KERJA = f'{AKAR}/kerja'
ALAT = f'{AKAR}/alat'
KAMUS = f'{ALAT}/kamus-math.yaml'
PEKERJA_MODEL = int(os.environ.get('MODEL_PEKERJA', '4'))  # kertas serentak di lapis model
SUMBER = ('edu', 'spmpaper', 'spmtrial')
JENIS_FOLDER = ('soalan', 'skema')
CSV_LAJUR = ['unit_id', 'kertas', 'jenis', 'bab_utama', 'bab_sampingan',
             'halaman', 'markah', 'keyakinan', 'status', 'jawapan']
BUANG = f'{KERJA}/buang.csv'   # kertas dibuang (pendua) — satu sumber, ditapis di sini
MARKAH_MAKS = 20               # > ini = jumlah markah seluruh halaman, bukan satu soalan
# Markah tertinggi satu soalan SPM (Bahagian C). Lebih daripada ini = sempadan
# telan soalan lain, jadi markah tidak boleh dipercayai.
MARKAH_MAKS_SOALAN = int(os.environ.get('AGIH_MARKAH_MAKS_SOALAN', '15'))
# Bilangan soalan tertinggi kertas subjektif SPM (K2): 17 (kertas lama 1803: 10).
NOMBOR_MAKS = int(os.environ.get('AGIH_NOMBOR_MAKS', '17'))
# Kertas objektif (K1) ada sampai 40 soalan; cap 17 hanya untuk subjektif.
NOMBOR_MAKS_OBJEKTIF = int(os.environ.get('AGIH_NOMBOR_MAKS_OBJEKTIF', '60'))


def muat_kamus(path=KAMUS):
    """kamus-math.yaml -> [(kod, nama, [kata])]; satu sumber kebenaran."""
    import yaml
    with open(path, encoding='utf-8') as f:
        d = yaml.safe_load(f)
    return [(kod, v['nama'], [k.lower() for k in v['kata']]) for kod, v in d.items()]


BAB = muat_kamus()

SOALAN_RE = re.compile(
    r'^[ \t]*(?:(?:soalan|untuk|for|use|utk|km|examiner[\'’]?s?|kegunaan|pemeriksa)\b'
    r'[ \t|:.,-]*|[§*•·|\'\"`]{0,3}[ \t]*)?(\d{1,2})(?=[\s.)\]]|$)', re.I | re.M)
MARKAH_RE = re.compile(r'\[?[ \t]*(\d{1,2})[ \t]*markah', re.I)
# "2 cm kepada 5 markah pada paksi mengufuk" = skala graf, bukan markah soalan.
SKALA_MARKAH_RE = re.compile(r'kepada\s+(\d{1,2})\s*markah', re.I)
OBJEKTIF_RE = re.compile(r'^[ \t]*[A-D][ \t]*[.)][ \t]', re.M)
KOD_HALAMAN_RE = re.compile(r'^[A-Z]{2,}[ \t]*[/|]')
RUMUS_HALAMAN_RE = re.compile(
    r'\b(?:rumus\s+matematik|mathematical\s+formulae?)\b', re.I)
# Tajuk bahagian yang menyambung senarai rumus di halaman berikutnya (2-4).
RUMUS_BAHAGIAN_RE = re.compile(
    r'\b(?:nombor\s+dan\s+operasi|numbers?\s+and\s+operations?'
    r'|perkaitan\s+dan\s+aljebra|relationship\s+and\s+algebra'
    r'|sukatan\s+dan\s+geometri|measurement\s+and\s+geometry'
    r'|statistik\s+dan\s+kebarangkalian|statistics\s+and\s+probability'
    r'|bentuk\s+dan\s+ruang|shapes?\s+and\s+space)\b', re.I)
# Muka depan (arahan bernombor 1..5) bukan halaman soalan.
COVER_RE = re.compile(r'jangan\s+buka|do\s+not\s+open', re.I)
RESYNC_MIN_SOALAN = 2


MULA_RE = re.compile(r'(jawab\s+semua\s+soalan|answer\s+all\s+questions)', re.I)
# Sesetengah K2 (CamScanner) mencantum nombor soalan dengan margin OCR:
# "- h ng'::'m 5 Rajah 3 menunjukkan" / "L Untuk 6 Dalam Rajah 4". Corak ketat
# hanya terima nombor di awal baris, jadi kertas begini runtuh jadi 1-2 unit.
# Corak longgar ini hanya dipakai bila corak ketat gagal (lihat cari_permulaan).
SOALAN_LEMBUT_RE = re.compile(r'^[^\d\n]{0,25}?(\d{1,2})[ \t]+(?=[A-Z(])', re.I | re.M)


KOD_KERTAS_RE = re.compile(
    r'(?:\b\d{4}\s*/?\s*\d{1,2}\b|\b[A-Z]{2,5}\s*/\s*\d{1,2}\b'
    r'|\bSULIT\b|\bCamScanner\b)')
TEPI_MAKS_BARIS = 4
TEPI_MAKS_PANJANG = 80


def _buang_kepala_kaki(teks, no_hal=None):
    """Kosongkan baris pengepala/kaki halaman (kod kertas 1449/1 dsb.).

    Nombor halaman berjalan di pengepala ("6 1449/1" atau "6" sendirian)
    boleh disalah anggap sebagai nombor soalan oleh SOALAN_RE. Hanya baris
    pendek di 4 baris atas atau 2 baris bawah setiap halaman disentuh.
    """
    baris = teks.split('\n')
    isi = [i for i, b in enumerate(baris) if b.strip()]
    buang = set()
    for i in set(isi[:5]) | set(isi[-3:]):
        b = baris[i].strip()
        if len(b) <= TEPI_MAKS_PANJANG and KOD_KERTAS_RE.search(b):
            buang.add(i)
    if no_hal is not None:
        for i in isi[:TEPI_MAKS_BARIS]:
            if baris[i].strip() == str(no_hal):
                buang.add(i)
    return '\n'.join(b for i, b in enumerate(baris) if i not in buang)


def halaman_soalan(hal):
    """Buang muka depan, halaman rumus dan sambungannya; kekalkan nombor halaman asal."""
    hasil, dalam_rumus = [], False
    for i, (no, teks) in enumerate(hal):
        if COVER_RE.search(teks[:1200]):
            continue
        tajuk = bool(RUMUS_HALAMAN_RE.search(teks[:1000]))
        bahagian = bool(RUMUS_BAHAGIAN_RE.search(teks[:1200]))
        if tajuk or (i < 5 and bahagian):
            dalam_rumus = True
            continue
        if dalam_rumus and bahagian:
            continue
        dalam_rumus = False
        hasil.append((no, _buang_kepala_kaki(teks, no)))
    return hasil


def cari_permulaan(hal, jenis=None):
    """[(pos_aksara, halaman, nombor)] permulaan soalan, menaik dan munasabah.

    Nombor bersendirian (jidar kiri) diterima hanya jika baris berikutnya teks
    sebenar — ini menolak nombor halaman yang diikuti kod kertas (MATE/2/5).
    Halaman rumus dibuang: senarai formula bernombor 1..18 akan mengacau.

    Kertas K2 ada "Jawab semua soalan" di muka depan, Bahagian A, B dan C —
    sauh terakhir bukan semestinya yang betul (14 Dis: 3 kertas runtuh jadi
    1 unit kerana sauh terakhir jatuh di halaman ruang jawapan). Jadi setiap
    sauh calon diuji, dan yang memberi jujukan soalan paling luas dipilih.
    """
    # Buang halaman rujukan formula sebelum mencari sauh/nombor. Nombor halaman
    # asal dikekalkan supaya julat imej soalan selepasnya tidak berubah.
    had = NOMBOR_MAKS if jenis == 'subjektif' else NOMBOR_MAKS_OBJEKTIF
    hal = halaman_soalan(hal)
    if not hal:
        return []
    penuh, halaman_pos = gabung(hal)
    # di hadapan soalan pertama, jadi jujukan dari awal mesti diuji juga.
    sauh = sorted({0} | {a.end() for a in MULA_RE.finditer(penuh)})
    terbaik = []
    for mula in sauh:
        calon = _calon_soalan(penuh, halaman_pos, mula, had=had)
        if _luas(calon) > _luas(terbaik):
            terbaik = calon
    if len(terbaik) >= 6:
        return terbaik
    longgar = []
    for mula in sauh:
        calon = _calon_soalan(penuh, halaman_pos, mula, SOALAN_LEMBUT_RE, had=had)
        if _luas(calon) > _luas(longgar):
            longgar = calon
    return longgar if _luas(longgar) > _luas(terbaik) else terbaik


def _luas(calon):
    """Skor pemilihan sauh: halaman berbeza dahulu, kemudian bilangan soalan.

    Halaman rumus (1..18 formula) hanya meliputi 2-3 halaman, soalan sebenar
    meliputi 10+; jadi halaman berbeza mengalahkan bilangan.
    """
    return (len({h for _, h, _ in calon}), len(calon))


def _calon_soalan(penuh, halaman_pos, mula, corak=SOALAN_RE, had=None):
    """Calon permulaan soalan selepas aksara `mula`, menaik (+1/+2 sahaja)."""
    calon = []
    had = NOMBOR_MAKS if had is None else had
    for m in corak.finditer(penuh):
        n = int(m.group(1))
        if not 1 <= n <= had or m.start() < mula:
            continue
        baki = penuh[m.end():(penuh.find('\n', m.end()) + 1) or len(penuh)]
        # nombor di tengah ayat ("9 ialah faktor bagi...") bukan permulaan soalan
        if re.match(r'[ \t]+[a-z]{2,}', baki):
            continue
        # deretan nombor ("9 17 28 33 44") ialah data rajah, bukan nombor soalan
        if re.fullmatch(r'\s*\d+(?:\s+\d+){2,}\s*', baki):
            continue
        if len(baki.strip()) < 8:
            # nombor bersendirian di jidar: lompat kod kertas / nombor halaman
            nxt = ''
            for b in penuh[m.end():m.end() + 300].split('\n')[1:]:
                b = b.strip()
                if re.fullmatch(r'(?:untuk|for|use|utk|km|kegunaan|pemeriksa|examiner[\'’]?s?|'
                                r'jawapan\s*/?\s*answer)[\W_]*', b, re.I):
                    continue
                if (b and not KOD_HALAMAN_RE.match(b) and not b.isdigit()
                        and not re.fullmatch(r'[\W_]+', b)):
                    nxt = b
                    break
            if len(nxt) < 25 or re.match(r'^\d{1,2}(?:[.)]|\s+[A-Z(])', nxt):
                # nombor diikuti baris soalan bernombor: nombor ini bukan soalan
                continue
        pos = m.start() if corak is SOALAN_RE else m.start(1)
        calon.append((pos, halaman_pos[pos], n))
    # buang ulangan berturut, paksa menaik (+1 / +2, toleransi satu nombor tercicir)
    bersih = []

    def resync(idx):
        """Benarkan sambung semula pada halaman baharu selepas jurang OCR.

        Sekurang-kurangnya dua nombor menaik diperlukan supaya satu nombor rawak
        tidak menjadi sauh baharu. Jujukan masih mesti selepas soalan terakhir.
        """
        if not bersih:
            return False
        pos, no_hal, nombor = calon[idx]
        if no_hal <= bersih[-1][1] or nombor <= bersih[-1][2] + 2:
            return False
        kira = 1
        for _, _, seterus in calon[idx + 1:]:
            if seterus <= nombor:
                continue
            if seterus not in (nombor + 1, nombor + 2):
                break
            kira += 1
            if kira >= RESYNC_MIN_SOALAN:
                return True
            nombor = seterus
        return False

    for i, item in enumerate(calon):
        if bersih and item[2] <= bersih[-1][2]:
            continue
        if bersih and item[2] not in (bersih[-1][2] + 1, bersih[-1][2] + 2):
            if not resync(i):
                continue
        if not bersih and item[2] > 3:
            continue
        bersih.append(item)
    return bersih


def gabung(hal):
    """Gabung halaman -> (teks penuh, peta halaman per aksara)."""
    penuh, peta = [], []
    for no_hal, t in hal:
        penuh.append(t + '\n')
        peta.extend([no_hal] * (len(t) + 1))
    teks = ''.join(penuh)
    return teks, peta[:len(teks)]


def log(*a):
    print(time.strftime('%H:%M:%S'), *a, flush=True)


def jalan(cmd, timeout=300, env=None):
    return subprocess.run(cmd, capture_output=True, timeout=timeout, env=env)


def halaman_pdf(pdf):
    out = jalan(['pdfinfo', pdf], timeout=120).stdout.decode('utf-8', 'ignore')
    for baris in out.splitlines():
        if baris.startswith('Pages:'):
            return int(baris.split()[1])
    return 0


def ocr_satu_pdf(tugas):
    """Raster seluruh PDF sekali, OCR setiap halaman, simpan .txt per halaman."""
    pdf, keluar, px = tugas
    os.makedirs(keluar, exist_ok=True)
    jumlah = halaman_pdf(pdf)
    if not jumlah:
        return pdf, 0, 'NO-PAGES'
    sudah = sum(1 for i in range(1, jumlah + 1)
                if os.path.exists(f'{keluar}/p-{i:04d}.txt') and os.path.getsize(f'{keluar}/p-{i:04d}.txt') > 0)
    if sudah == jumlah:
        return pdf, 0, 'SKIP'
    tmp = tempfile.mkdtemp(prefix='ocr-')
    try:
        r = jalan(['pdftoppm', '-scale-to', str(px), '-gray', '-png', pdf, f'{tmp}/h'], timeout=3600)
        if r.returncode != 0:
            return pdf, 0, 'RASTER-GAGAL'
        png = sorted(f for f in os.listdir(tmp) if f.endswith('.png'))
        baru = 0
        for p in png:
            no = re.search(r'h-?(\d+)\.png$', p)
            if not no:
                continue
            i = int(no.group(1))
            sasaran = f'{keluar}/p-{i:04d}.txt'
            if os.path.exists(sasaran) and os.path.getsize(sasaran) > 0:
                continue
            env = dict(os.environ, OMP_THREAD_LIMIT='1')
            t = jalan(['tesseract', f'{tmp}/{p}', 'stdout', '-l', 'eng', '--psm', '6'],
                      timeout=300, env=env)
            teks = t.stdout.decode('utf-8', 'ignore')
            with open(sasaran, 'w', encoding='utf-8') as f:
                f.write(teks)
            baru += 1
        return pdf, baru, 'OK'
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def senarai_pdf():
    hasil = []
    for src in SUMBER:
        for sub in JENIS_FOLDER:
            d = f'{CORPUS}/{src}/{sub}'
            if not os.path.isdir(d):
                continue
            for f in sorted(os.listdir(d)):
                if f.endswith('.pdf') and os.path.getsize(f'{d}/{f}') > 0:
                    hasil.append((src, sub, f, f'{d}/{f}'))
    # soalan dahulu (sempadan hanya perlukan soalan), skema kemudian
    hasil.sort(key=lambda x: (x[1] != 'soalan', x[0], x[2]))
    return hasil


def step_ocr(args):
    pdfs = senarai_pdf()
    if args.kertas:
        pdfs = [x for x in pdfs if args.kertas in x[2]]
    if args.max_kertas:
        pdfs = pdfs[:args.max_kertas]
    tugas = [(p, f'{KERJA}/ocr/{src}/{sub}/{os.path.splitext(f)[0]}', args.px)
             for src, sub, f, p in pdfs]
    log(f'OCR: {len(tugas)} PDF, {args.pekerja} pekerja, skala {args.px}px')
    mula = time.time()
    siap = 0
    gagal = []
    with ProcessPoolExecutor(max_workers=args.pekerja) as ex:
        futs = {ex.submit(ocr_satu_pdf, t): t[0] for t in tugas}
        for fu in as_completed(futs):
            pdf, n, status = fu.result()
            siap += 1
            if status not in ('OK', 'SKIP'):
                gagal.append([pdf, status])
                log(f'  GAGAL {os.path.basename(pdf)} {status}')
            elif n:
                log(f'  [{siap}/{len(tugas)}] +{n} halaman  {os.path.basename(pdf)}  ({time.time()-mula:.0f}s)')
            if args.masa_minit and (time.time() - mula) / 60 > args.masa_minit:
                log('HAD MASA TERCAPAI — berhenti, boleh sambung semula')
                for f2 in futs:
                    f2.cancel()
                break
    sisa = [os.path.basename(p) for p, k, d in tugas
            if not os.path.isdir(d) or len(os.listdir(d)) == 0]
    log(f'OCR selesai: {siap}/{len(tugas)} diproses, {len(gagal)} gagal, {len(sisa)} belum, {time.time()-mula:.0f}s')
    return gagal


def teks_kertas(src, sub, stem):
    d = f'{KERJA}/ocr/{src}/{sub}/{stem}'
    if not os.path.isdir(d):
        return []
    hal = []
    for f in sorted(os.listdir(d)):
        m = re.match(r'p-(\d+)\.txt$', f)
        if not m:
            continue
        with open(f'{d}/{f}', encoding='utf-8', errors='ignore') as fh:
            hal.append((int(m.group(1)), fh.read()))
    return hal


def jenis_kertas(nama, teks):
    n = nama.lower()
    if any(k in n for k in ('k1', 'kertas-1', 'kertas 1', 'paper 1', 'paper-1', 'paper1')):
        return 'objektif'
    if any(k in n for k in ('k2', 'kertas-2', 'kertas 2', 'paper 2', 'paper-2', 'paper2')):
        return 'subjektif'
    pilihan = len(OBJEKTIF_RE.findall(teks))
    return 'objektif' if pilihan >= 12 else 'subjektif'


def step_sempadan(args):
    pdfs = senarai_pdf()
    if args.kertas:
        pdfs = [x for x in pdfs if args.kertas in x[2]]
    baris = []
    ringkas = {'kertas': 0, 'unit': 0, 'auto': 0, 'semakan': 0, 'tanpa_ocr': 0, 'jenis': {'objektif': 0, 'subjektif': 0}}
    for src, sub, nama, path in pdfs:
        stem = os.path.splitext(nama)[0]
        hal = teks_kertas(src, sub, stem)
        if not hal:
            ringkas['tanpa_ocr'] += 1
            continue
        hal = halaman_soalan(hal)
        adalah_skema = sub == 'skema'
        teks_penuh = '\n'.join(t for _, t in hal)
        jenis = jenis_kertas(nama, teks_penuh)
        if adalah_skema:
            continue
        ringkas['kertas'] += 1
        ringkas['jenis'][jenis] += 1
        # kumpul permulaan soalan; nombor boleh bersendirian di jidar kiri
        starts = cari_permulaan(hal, jenis)
        if not starts:
            baris.append([f'{src}:{stem}#0', f'{src}/{nama}', jenis, '', '', '', '', '',
                          'semakan:tiada-nombor-soalan'])
            ringkas['semakan'] += 1
            continue
        penuh, halaman_pos = gabung(hal)
        for idx, (pos, no_hal, no) in enumerate(starts):
            pos_tamat = starts[idx + 1][0] if idx + 1 < len(starts) else len(penuh)
            teks_unit = penuh[pos:pos_tamat]
            hal_mula = halaman_pos[pos]
            hal_tamat = halaman_pos[max(pos, pos_tamat - 1)]
            # jumlah bahagian ([40 markah]) bukan markah satu soalan — SPM maks 12
            mm = [int(x) for x in MARKAH_RE.findall(teks_unit) if int(x) <= 12]
            # buang penanda skala graf yang menyamar sebagai markah soalan
            for v in (int(x) for x in SKALA_MARKAH_RE.findall(teks_unit)):
                if v in mm:
                    mm.remove(v)
            if jenis == 'objektif':
                markah = 1
            elif mm:
                # sesetengah kertas cetak jumlah di hujung: jumlah == hasil tambah bahagian
                markah = mm[-1] if len(mm) > 1 and mm[-1] == sum(mm[:-1]) else sum(mm)
            else:
                markah = 0
            span = hal_tamat - hal_mula + 1
            if markah > MARKAH_MAKS_SOALAN:
                status = 'semakan:markah-besar'
            elif jenis == 'subjektif' and not mm:
                status = 'semakan:tiada-markah'
            elif span > 2 and 'Jawapan' not in teks_unit:
                # ruang jawapan bercetak menjadikan soalan panjang secara sah
                status = 'semakan:lebih-2-halaman'
            else:
                status = 'auto'
            baris.append([f'{src}:{stem}#{no}', f'{src}/{nama}', jenis, '', '',
                          f'{hal_mula}' if span == 1 else f'{hal_mula}-{hal_tamat}',
                          markah, '', status])
            ringkas['unit'] += 1
            ringkas['auto' if status == 'auto' else 'semakan'] += 1
    keluar = args.sempadan_keluar
    if not os.path.isabs(keluar):
        keluar = os.path.join(AKAR, keluar)
    ringkasan_keluar = args.ringkasan_keluar
    if not os.path.isabs(ringkasan_keluar):
        ringkasan_keluar = os.path.join(AKAR, ringkasan_keluar)
    os.makedirs(os.path.dirname(keluar), exist_ok=True)
    with open(keluar, 'w', newline='', encoding='utf-8') as f:
        w = csv.writer(f)
        w.writerow(CSV_LAJUR)
        w.writerows(baris)
    os.makedirs(os.path.dirname(ringkasan_keluar), exist_ok=True)
    with open(ringkasan_keluar, 'w', encoding='utf-8') as f:
        json.dump(ringkas, f, indent=2, ensure_ascii=False)
    log(f'sempadan: {ringkas["unit"]} unit dari {ringkas["kertas"]} kertas '
        f'(auto {ringkas["auto"]}, semakan {ringkas["semakan"]}, tanpa-OCR {ringkas["tanpa_ocr"]})')
    return ringkas


def bilang_kata(t, k):
    """Kira kata kunci; kata pendek (sin, kos, tan, set) mesti sempadan kata,
    kalau tidak 'mesin'/'tanah'/'kosong' dikira trigonometri."""
    if len(k) <= 4 and ' ' not in k:
        return len(re.findall(r'\b' + re.escape(k) + r'\b', t))
    return t.count(k)


def skor_bab(teks):
    t = teks.lower()
    skor = {}
    for kod, nama, kata in BAB:
        s = 0
        for k in kata:
            s += bilang_kata(t, k)
        if s:
            skor[kod] = s
    if not skor:
        return '', '', 0.0
    susun = sorted(skor.items(), key=lambda x: -x[1])
    utama, tertinggi = susun[0]
    kedua = susun[1][1] if len(susun) > 1 else 0
    jumlah = sum(skor.values())
    keyakinan = round((tertinggi - 0.5 * kedua) / jumlah, 2)
    keyakinan = max(0.0, min(keyakinan, 0.99))
    sampingan = susun[1][0] if kedua and kedua >= 0.5 * tertinggi else ''
    return utama, sampingan, keyakinan


def halaman_set(field):
    """'7' -> {7}, '7-9' -> {7,8,9}"""
    if not field:
        return set()
    if '-' in field:
        a, b = field.split('-', 1)
        return set(range(int(a), int(b) + 1))
    return {int(field)}


def label_jawapan():
    """kerja/jawapan.csv -> {kertas: label}; kosong kalau pasang.py belum jalan."""
    p = f'{KERJA}/jawapan.csv'
    if not os.path.exists(p):
        return {}
    with open(p, newline='', encoding='utf-8') as f:
        return {r['kertas']: r['label'] for r in csv.DictReader(f)}


def senarai_buang():
    """Kertas yang tidak masuk bank (pendua) — kerja/buang.csv."""
    if not os.path.exists(BUANG):
        return set()
    with open(BUANG, newline='', encoding='utf-8') as f:
        return {r['kertas'] for r in csv.DictReader(f) if r.get('kertas')}


def unit_sah(row):
    """Markah > MARKAH_MAKS = sempadan telan beberapa soalan, bukan satu unit.

    shortcut: markah 0 (87 unit subjektif) diterima kerana teks soalan masih sah,
    markah hanya dipakai untuk `kongsi`; naik taraf bila kongsi jadi gerbang.
    """
    m = (row.get('markah') or '').strip()
    return m.isdigit() and int(m) <= MARKAH_MAKS


def step_pasang(args):
    cmd = [sys.executable, f'{ALAT}/pasang.py']
    if args.kertas:
        cmd += ['--kertas', args.kertas]
    r = subprocess.run(cmd, capture_output=True, text=True)
    for ln in (r.stdout or '').splitlines():
        log('  ' + ln)
    if r.returncode:
        log('PASANG GAGAL: ' + (r.stderr or '')[-200:])


def step_model(args):
    """Lapis 2: model semak calon bab, kemudian gabung ke bab.csv."""
    cmd = [sys.executable, f'{ALAT}/tag_model.py', '--pekerja', str(PEKERJA_MODEL)]
    if args.kertas:
        cmd += ['--kertas', args.kertas]
    r = subprocess.run(cmd, capture_output=True, text=True)
    for ln in (r.stdout or '').splitlines():
        log('  ' + ln)
    if r.returncode:
        log('MODEL GAGAL: ' + (r.stderr or '')[-200:])
        return
    gabung_model()


def step_potong(args):
    cmd = [sys.executable, f'{ALAT}/potong.py']
    if args.kertas:
        cmd += ['--kertas', args.kertas]
    r = subprocess.run(cmd, capture_output=True, text=True)
    for ln in (r.stdout or '').splitlines():
        log('  ' + ln)
    if r.returncode:
        log('POTONG GAGAL: ' + (r.stderr or '')[-200:])


def gabung_model():
    """Model mengalahkan kamus: bab + keyakinan diganti, status ikut keyakinan."""
    p_model, p_bab = f'{KERJA}/model.csv', f'{KERJA}/bab.csv'
    if not (os.path.exists(p_model) and os.path.exists(p_bab)):
        return
    with open(p_model, newline='', encoding='utf-8') as f:
        model = {r['unit_id']: r for r in csv.DictReader(f)}
    with open(p_bab, newline='', encoding='utf-8') as f:
        bab = list(csv.DictReader(f))
    tukar = semak = 0
    for r in bab:
        m = model.get(r['unit_id'])
        if not m:
            continue
        if m['bab_utama'] != r['bab_utama']:
            tukar += 1
        r['bab_utama'] = m['bab_utama']
        r['bab_sampingan'] = m['bab_sampingan']
        r['keyakinan'] = m['keyakinan']
        yakin = float(m['keyakinan'] or 0)
        r['status'] = 'auto' if yakin >= 0.9 else 'semakan:model-' + str(yakin)
        if yakin < 0.9:
            semak += 1
    with open(p_bab, 'w', newline='', encoding='utf-8') as f:
        w = csv.DictWriter(f, fieldnames=CSV_LAJUR)
        w.writeheader()
        w.writerows(bab)
    log(f'model gabung: {len(model)} unit ditag, {tukar} bab berubah kamus, '
        f'{semak} masih semakan -> {p_bab}')


def step_bab(args):
    masuk = f'{KERJA}/boundary.csv'
    if not os.path.exists(masuk):
        log('boundary.csv tiada — jalankan "sempadan" dahulu')
        return
    with open(masuk, newline='', encoding='utf-8') as f:
        rows = list(csv.DictReader(f))
    label = label_jawapan()
    if not label:
        log('AMARAN: jawapan.csv tiada — jalankan "pasang" dahulu; status akan "tiada"')
    cache = {}
    baris, semakan = [], []
    keluar = f'{KERJA}/bab.csv'
    auto = semak = langkau = 0
    buang = senarai_buang()
    for r in rows:
        if r['kertas'] in buang or not unit_sah(r):
            langkau += 1
            continue
        src, nama_kertas = r['kertas'].split('/', 1)
        if not os.path.exists(f'{CORPUS}/{src}/soalan/{nama_kertas}'):
            # PDF sudah dipindah ke `skema/` (tersalah letak) — boundary.csv lama
            # masih menyebutnya, jadi tapis di sini juga.
            langkau += 1
            continue
        stem = os.path.splitext(nama_kertas)[0]
        kunci = f'{src}/{stem}'
        if kunci not in cache:
            cache[kunci] = teks_kertas(src, 'soalan', stem)
        hal = cache[kunci]
        perkataan = halaman_set(r['halaman'])
        teks = '\n'.join(t for h, t in hal if h in perkataan)
        utama, sampingan, keyakinan = skor_bab(teks)
        sebab = r['status']
        if not utama:
            sebab = 'tiada-kata-kunci'
        elif keyakinan < 0.9 or sebab != 'auto':
            sebab = 'keyakinan-' + str(keyakinan)
        if sebab != 'auto':
            semakan.append([r['unit_id'], sebab])
            semak += 1
        else:
            auto += 1
        baris.append([r['unit_id'], r['kertas'], r['jenis'], utama, sampingan,
                      r['halaman'], r['markah'], keyakinan,
                      'auto' if sebab == 'auto' else 'semakan:' + sebab,
                      # jawapan.csv kunci = nama fail sahaja, bukan 'src/nama'
                      label.get(nama_kertas, label.get(r['kertas'], 'tiada'))])
    with open(keluar, 'w', newline='', encoding='utf-8') as f:
        w = csv.writer(f)
        w.writerow(CSV_LAJUR)
        w.writerows(baris)
    with open(f'{KERJA}/semakan.csv', 'w', newline='', encoding='utf-8') as f:
        w = csv.writer(f)
        w.writerow(['unit_id', 'sebab'])
        w.writerows(semakan)
    log(f'bab: {len(baris)} unit — auto {auto}, semakan {semak}, langkau {langkau} '
        f'-> {keluar} (baris semakan: kerja/semakan.csv)')
    # SENGAJA tidak gabung model.csv di sini: `model.csv` ialah lapisan v2 yang
    # dibina atas teks tercemar (halaman rumus). `step_model` masih gabung bila
    # dipanggil sendiri; bank menunggu tag v3 (lihat cantum_v3.py).


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('langkah', choices=['semua', 'ocr', 'pasang', 'sempadan', 'bab',
                                        'model', 'potong'])
    ap.add_argument('--pekerja', type=int, default=3)
    ap.add_argument('--px', type=int, default=2400, help='panjang sisi terpanjang PNG')
    ap.add_argument('--max-kertas', type=int, default=0)
    ap.add_argument('--kertas', default='', help='tapis nama fail (untuk ujian satu set)')
    ap.add_argument('--masa-minit', type=int, default=0)
    ap.add_argument('--nice', type=int, default=10)
    ap.add_argument('--sempadan-keluar', default=os.environ.get(
        'AGIH_SEMPADAN_KELUAR', 'kerja/boundary.csv'),
        help='CSV sempadan; gunakan laluan lain untuk dry-run')
    ap.add_argument('--ringkasan-keluar', default=os.environ.get(
        'AGIH_RINGKASAN_KELUAR', 'kerja/ringkasan_sempadan.json'),
        help='JSON ringkasan; gunakan laluan lain untuk dry-run')
    args = ap.parse_args()
    if args.langkah in ('semua', 'sempadan'):
        log('CFG sempadan:', args.sempadan_keluar, args.ringkasan_keluar)
    if args.nice:
        try:
            os.nice(args.nice)
        except Exception:
            pass
    os.makedirs(KERJA, exist_ok=True)
    if args.langkah in ('semua', 'ocr'):
        step_ocr(args)
    if args.langkah in ('semua', 'pasang'):
        step_pasang(args)
    if args.langkah in ('semua', 'sempadan'):
        step_sempadan(args)
    if args.langkah in ('semua', 'bab'):
        step_bab(args)
    if args.langkah in ('semua', 'model'):
        step_model(args)
    if args.langkah in ('semua', 'potong'):
        step_potong(args)


if __name__ == '__main__':
    main()
