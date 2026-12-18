#!/usr/bin/env python3
"""L3 — teks soalan -> HTML+KaTeX, jadual -> HTML, rajah lain -> crop imej asal.

    python3 alat/umum/l3_bina.py --unit 'spmpaper:MATEMATIK K2 MPSM JOHOR-2024#6'
    python3 alat/umum/l3_bina.py --unit U1 --unit U2 --paksa
    python3 alat/umum/l3_bina.py --kertas MPSM --had 2
    python3 alat/umum/l3_bina.py --semua

Model (free -> sandaran berbayar melalui model.py, cache ikut hash):
  P1 jenis rajah | P2 bbox + tanda bertindih | P3 teks math/jadual kabur | L3 teks
Kebenaran visual = imej asal bank/imej (bukan hasil L2/bersih).
HTML disimpan per halaman: <section data-halaman="N">...</section>.
Output:
  kerja/umum/teks/<sumber>/<stem>/<unit>/unit.json  (html + rajah + OCR per halaman)
  bank/rajah/<sumber>/<stem>/<unit>/rNN.png
  kerja/umum/l3.csv  — disimpan selepas setiap unit (kunci + atomik)
Resume: log berjaya + unit.json wujud + tidak lebih lama daripada input -> langkau.
--paksa hanya dibenarkan dengan --unit tersenarai.
"""
import argparse
import csv
import json
import os
import re
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import metrik
import model

AKAR = model.AKAR
CFG = {
    'unit_csv': os.environ.get('L3_UNIT_CSV', os.path.join(AKAR, 'bank/unit.csv')),
    'imej_dir': os.environ.get('IMEJ_DIR', os.path.join(AKAR, 'bank/imej')),
    'bersih_dir': os.environ.get('L3_BERSIH_DIR', os.path.join(AKAR, 'kerja/umum/bersih')),
    'ocr_dir': os.environ.get('L3_OCR_DIR', os.path.join(AKAR, 'kerja/ocr')),
    'ocr_v5_dir': os.environ.get('L3_OCR_V5_DIR', os.path.join(AKAR, 'kerja/ocr-v5')),
    'ocr_v5_csv': os.environ.get('L3_OCR_V5_CSV', os.path.join(AKAR, 'kerja/umum/ocr-v5.csv')),
    'teks_dir': os.environ.get('L3_TEKS_DIR', os.path.join(AKAR, 'kerja/umum/teks')),
    'rajah_dir': os.environ.get('L3_RAJAH_DIR', os.path.join(AKAR, 'bank/rajah')),
    'log': os.environ.get('L3_LOG', os.path.join(AKAR, 'kerja/umum/l3.csv')),
    'pad': int(os.environ.get('L3_PAD', '12')),
    'kualiti': int(os.environ.get('L3_KUALITI', '102')),
    'min_bbox': int(os.environ.get('L3_MIN_BBOX', '20')),
}
JENIS_RAJAH = ['jadual', 'graf_fungsi', 'skala', 'ruang_jawapan',
               'pelan_dongakan', 'grid_unit', 'transformasi', 'lokus',
               'bearing', 'gambar', 'rajah_lain']
LAJUR_LOG = ['unit_id', 'fail_html', 'langkah', 'rajah', 'model', 'masa', 'nota', 'worker']
POLA_SECTION = re.compile(
    r'<section\b[^>]*\bdata-halaman=["\']?(\d+)["\']?[^>]*>(.*?)</section>', re.S | re.I)


def magick(*args):
    r = subprocess.run(['magick', *args], capture_output=True, text=True)
    if r.returncode != 0:
        raise RuntimeError((r.stderr or '').strip()[-200:])
    return r.stdout.strip()


def nama_folder(unit_id):
    return re.sub(r'[^A-Za-z0-9#-]+', '-', unit_id).strip('-')


def soalan_blok(teks, boleh):
    baris = teks.splitlines()
    # PP-OCRv5: nombor halaman bersendirian di baris pertama, kemudian nombor
    # soalan bersendirian; gabung semula sebelum pecah ikut soalan
    if (len(baris) >= 3 and re.match(r'^\s*\d{1,3}\s*$', baris[0])
            and re.match(r'^\s*\d{1,2}\s*$', baris[1])):
        baris = baris[1:]
    gabung, i = [], 0
    while i < len(baris):
        m = re.match(r'^\s*(\d{1,2})\s*$', baris[i])
        if m and i + 1 < len(baris) and not re.match(r'^\s*\d', baris[i + 1]):
            gabung.append(m.group(1) + ' ' + baris[i + 1].strip())
            i += 2
        else:
            gabung.append(baris[i])
            i += 1
    blok, semasa, buf, terakhir = {}, None, [], 0
    for baris in gabung:
        m = re.match(r'\s*(?:soalan\s*)?(\d{1,2})(?=[\s.)\]]|$)', baris)
        if m and int(m.group(1)) in boleh and int(m.group(1)) >= terakhir:
            n = int(m.group(1))
            terakhir = n
            if semasa != n:
                if semasa is not None:
                    blok[semasa] = '\n'.join(buf)
                semasa, buf = n, [baris]
                continue
        if semasa is not None:
            buf.append(baris)
    if semasa is not None:
        blok[semasa] = '\n'.join(buf)
    return blok


def halaman_senarai(medan):
    return [int(re.sub(r'\D', '', os.path.splitext(os.path.basename(x))[0]) or 0)
            for x in (medan or '').split(';') if x.strip()]


def imej_halaman(rel):
    """Imej asal bank/imej = kebenaran visual L3 (bukan hasil L2/bersih)."""
    p = os.path.join(CFG['imej_dir'], rel)
    return p if os.path.exists(p) else None


def ocr_v5_lulus():
    """Set fail imej rel yang ada teks PP-OCRv5 lulus (lapisan OCR kedua)."""
    hasil = set()
    if not os.path.exists(CFG['ocr_v5_csv']):
        return hasil
    with open(CFG['ocr_v5_csv'], newline='', encoding='utf-8') as f:
        for r in csv.DictReader(f):
            if str(r.get('lulus', '')).strip() == '1' and r.get('fail'):
                hasil.add(r['fail'])
    return hasil


def teks_unit(rows, row):
    """Teks OCR unit per halaman; potong ikut nombor soalan bila boleh."""
    v5 = ocr_v5_lulus()
    bagian = row['kertas'].split('/', 1)
    src, stem = bagian[0], os.path.splitext(bagian[1])[0]
    no = int(row['unit_id'].rsplit('#', 1)[-1])
    muka = halaman_senarai(row['imej'])
    peta = {}
    for r in rows:
        if r['kertas'] != row['kertas']:
            continue
        n = int(r['unit_id'].rsplit('#', 1)[-1])
        for h in halaman_senarai(r['imej']):
            peta.setdefault(h, set()).add(n)
    peta_teks, muka_sah = {}, []
    for h in muka:
        rel = f'{src}/{stem}/p{h:02d}.jpg'
        p = os.path.join(CFG['ocr_dir'], src, 'soalan', stem, f'p-{h:04d}.txt')
        if rel in v5:
            p5 = os.path.join(CFG['ocr_v5_dir'], src, 'soalan', stem, f'p-{h:04d}.txt')
            if os.path.exists(p5):
                p = p5
        if not os.path.exists(p):
            muka_sah.append(h)
            peta_teks[h] = ''
            continue
        teks = open(p, encoding='utf-8', errors='ignore').read()
        blok = soalan_blok(teks, peta.get(h, {no}))
        if blok and no not in blok:
            # halaman ini milik soalan lain (unit hanya berkongsi sempadan)
            continue
        # halaman dalam sempadan unit dikekalkan (termasuk sambungan
        # Jawapan/Answer); memotong di sini membuang ruang jawapan dari HTML
        teks_h = blok.get(no, teks)
        muka_sah.append(h)
        peta_teks[h] = teks_h
    muka_sah = muka_sah or muka
    halaman_teks = [(h, peta_teks.get(h, '')) for h in muka_sah]
    return halaman_teks, src, stem, muka, muka_sah


def teks_bertaanda(halaman_teks):
    return '\n'.join(f'[HALAMAN {h}]\n{t}' for h, t in halaman_teks).strip()


def prompt_p1():
    return (
        "Engkau penganalisis kertas Matematik SPM. Lihat imej halaman ini. "
        "Kenal pasti SETIAP rajah, jadual, gambar atau ruang jawapan lukis yang "
        "bukan teks soalan biasa (contoh: graf fungsi, skala, ruang jawapan, "
        "pelan/dongakan, grid unit, transformasi, lokus, bearing, jadual, gambar). "
        "Abaikan teks soalan, header, watermark/promo dan nombor halaman. "
        "Untuk setiap satu, beri jenis dari senarai: " + ', '.join(JENIS_RAJAH) + ". "
        "Balas JSON sahaja tanpa teks lain: "
        '{"rajah":[{"jenis":"rajah_lain","keterangan":"ringkas","tindih":false}]} '
        'Jika tiada: {"rajah":[]}'
    )


def prompt_p2(senarai):
    return (
        "Engkau pengesan kotak rajah pada halaman kertas Matematik SPM. "
        "Senarai rajah yang telah dikenal pasti:\n" + json.dumps(senarai, ensure_ascii=False) + "\n"
        "Untuk SETIAP rajah beri kotak sempadan dalam koordinat ternormal 0-1000: "
        '[x0,y0,x1,y1] (x dari kiri, y dari atas), serta sama ada ada tulisan tangan/tanda '
        "bertindih pada rajah itu (tindih: true/false). Kotak mesti meliputi keseluruhan "
        "rajah termasuk label dan paksi, tetapi bukan teks soalan. "
        "Jangan masukkan kapsyen 'Rajah N / Diagram N' dalam kotak "
        "(kapsyen ditulis semula sebagai teks HTML). "
        "Balas JSON sahaja: "
        '{"rajah":[{"jenis":"...","keterangan":"...","bbox":[x0,y0,x1,y1],"tindih":false}]}'
    )


def prompt_p3(teks_ocr):
    return (
        "Engkau penyemak OCR Matematik SPM. Lihat imej halaman dan banding dengan teks OCR di bawah "
        "(setiap halaman ditanda [HALAMAN N]). "
        "Senaraikan HANYA pembetulan yang benar-benar salah baca: token matematik/simbol/angka "
        "yang kabur, ejaan yang jelas salah, serta baris teks OCR yang bukan teks sebenar "
        "(artifak/cap air/promo/kaki halaman — isi betul=''). Jangan betulkan nombor, label soalan, "
        "atau frasa yang memang tercetak begitu dalam imej walaupun kelihatan janggal atau "
        "bercanggah dengan bahagian lain (cth typo asal kertas). Jika ada jadual, taip semula "
        "keseluruhan jadual sebagai HTML <table> yang sah (kandungan sama, tiada reka nilai baharu). "
        "Jika tiada isu, pulangkan senarai kosong dan jadual_html kosong. "
        "Balas JSON sahaja: "
        '{"pembetulan":[{"asal":"...","betul":"...","sebab":"..."}],"jadual_html":""}\n\n'
        "TEKS OCR:\n" + teks_ocr[:4000]
    )


def tanda_gambar_jadual(rajah):
    """Gambar yang kotaknya bertindih ~sepenuhnya dengan jadual = objek sama
    (cth resit): guna HTML jadual sahaja, jangan crop gambar itu sekali lagi."""
    def kotak(b):
        try:
            v = [float(x) for x in b]
        except Exception:
            return None
        x0, x1 = sorted((v[0], v[2])); y0, y1 = sorted((v[1], v[3]))
        return x0, y0, x1, y1
    lasak = {i: kotak(r.get('bbox') or []) for i, r in enumerate(rajah)}
    for i, r in enumerate(rajah):
        if str(r.get('jenis') or '').lower() == 'jadual':
            continue
        a = lasak[i]
        if not a:
            continue
        aa = max(0, a[2] - a[0]) * max(0, a[3] - a[1])
        if aa <= 0:
            continue
        for j, t in enumerate(rajah):
            if i == j or str(t.get('jenis') or '').lower() != 'jadual':
                continue
            if t.get('halaman') != r.get('halaman'):
                continue
            b = lasak[j]
            if not b:
                continue
            ia = max(0, min(a[2], b[2]) - max(a[0], b[0])) * max(0, min(a[3], b[3]) - max(a[1], b[1]))
            tb = max(0, (b[2] - b[0]) * (b[3] - b[1]))
            if tb > 0 and ia / tb >= 0.8:
                r['_sama_jadual'] = f'r{j+1:02d}'
                break


def prompt_l3(teks_ocr, rajah, p3, halaman):
    jenis = ', '.join(f"r{i+1:02d}={r['jenis']}" for i, r in enumerate(rajah)
                       if not r.get('_sama_jadual')) or 'tiada'
    return (
        "Engkau penyalin kertas soalan Matematik SPM ke HTML. Tukar teks OCR di bawah "
        "kepada HTML bersih: satu <p> per perenggan; matematik guna KaTeX dalam "
        "\\( ... \\) (inline) atau \\[ ... \\] (paparan); jadual guna <table> HTML; "
        "JANGAN lukis semula rajah — letak placeholder <figure data-rajah=\"rNN\"></figure> "
        "di tempat rajah itu (jenis: " + jenis + "). "
        "Setiap halaman dalam TEKS OCR ditanda [HALAMAN N]. Hasilkan SATU "
        "<section data-halaman=\"N\"> ... </section> bagi SETIAP halaman berikut, ikut urutan: "
        + ', '.join(str(h) for h in halaman) + ". N mesti sama dengan penanda halaman; "
        "setiap halaman tepat sekali; jangan gabung, cipta atau buang halaman. "
        "Betulkan ejaan/OCR yang jelas salah "
        "(contoh 'scbuah' -> 'sebuah', '¢cm' -> 'cm') tanpa mengubah maksud. "
        "Jangan ubah nombor, label soalan, atau frasa yang tercetak dalam imej walaupun "
        "kelihatan janggal atau bercanggah dengan bahagian lain (cth typo asal kertas) — "
        "kekalkan seperti asal. Kekalkan teks BM dan Inggeris jika kedua-duanya ada. "
        "Jangan tambah nota jawapan. "
        "Buang header/kaki halaman (kod kertas seperti 1449/2, Hak Cipta, SULIT, "
        "LIHAT HALAMAN SEBELAH, nombor halaman), watermark dan promo — jangan masukkan dalam HTML. "
        "Pembetulan OCR disyorkan: " + json.dumps(p3.get('pembetulan', []), ensure_ascii=False) + "\n"
        "Jadual HTML (jika ada, guna ini): " + (p3.get('jadual_html') or 'tiada') + "\n"
        "Balas JSON sahaja: {\"html\":\"...\"}\n\nTEKS OCR:\n" + teks_ocr[:6000]
    )


def pecah_section(html, halaman):
    """Pecah HTML L3 ikut <section data-halaman="N">; wajib lengkap, tiada pendua."""
    jumpa = POLA_SECTION.findall(html or '')
    no = [int(h) for h, _ in jumpa]
    if len(no) != len(set(no)) or sorted(no) != sorted(halaman):
        raise RuntimeError(f'halaman_tidak_lengkap: dapat={no} perlu={halaman}')
    peta = {int(h): isi for h, isi in jumpa}
    return {h: peta[h] for h in halaman}


def kotak_piksel(bbox, w, h):
    # shortcut: bbox 0-1000 dianggap ternormal; koordinat piksel <=1000 pada
    # halaman kecil boleh tersalah tafsir — semak semula jika crop meleset.
    try:
        x0, y0, x1, y1 = [int(round(float(v))) for v in bbox]
    except Exception:
        return None
    if max(abs(x0), abs(y0), abs(x1), abs(y1)) <= 1000 and (x1 > 0 or y1 > 0):
        if x1 <= 1000 and y1 <= 1000 and x1 <= 1000:
            x0, x1 = round(x0 * w / 1000), round(x1 * w / 1000)
            y0, y1 = round(y0 * h / 1000), round(y1 * h / 1000)
    x0, x1 = sorted((max(0, x0 - CFG['pad']), min(w, x1 + CFG['pad'])))
    y0, y1 = sorted((max(0, y0 - CFG['pad']), min(h, y1 + CFG['pad'])))
    if x1 - x0 < CFG['min_bbox'] or y1 - y0 < CFG['min_bbox']:
        return None
    return x0, y0, x1 - x0, y1 - y0


def bina_unit(row, rows):
    halaman_teks, src, stem, muka, muka_sah = teks_unit(rows, row)
    folder = nama_folder(row['unit_id'])
    imej_rel = [x[len('imej/'):] if x.startswith('imej/') else x
                for x in row['imej'].split(';') if x.strip()]
    # shortcut: halaman dikongsi dua soalan -> rajah soalan jiran mungkin terbawa
    imej_list = [(h, rel, imej_halaman(rel)) for h, rel in zip(muka, imej_rel)
                 if h in muka_sah]
    imej_list = [(h, rel, p) for h, rel, p in imej_list if p]
    if not imej_list:
        raise RuntimeError('tiada imej halaman')
    imej_utama = imej_list[0][2]
    halaman = [h for h, _, _ in imej_list]
    peta_teks = dict(halaman_teks)
    halaman_teks = [(h, peta_teks.get(h, '')) for h in halaman]
    teks_ocr = '\n'.join(t for _, t in halaman_teks).strip()
    teks_ba = teks_bertaanda(halaman_teks)
    uid = row['unit_id']

    # P1 — klasifikasi jenis rajah (setiap halaman unit)
    rajah_p1 = []
    for h, rel, p in imej_list:
        d1, _ = model.tanya(prompt_p1(), imej=p, jenis='object',
                            konteks=f'L3:{uid}:P1:p{h}')
        for r in d1.get('rajah', []):
            if not isinstance(r, dict):
                continue
            r = dict(r)
            r['halaman'] = h
            r['_imej'] = p
            rajah_p1.append(r)

    # P2 — bbox + tanda bertindih (halaman utama dahulu; satu panggilan ikut halaman)
    rajah = []
    for h, rel, p in imej_list:
        calon = [r for r in rajah_p1 if r['halaman'] == h]
        if not calon:
            continue
        ringkas = [{'jenis': r.get('jenis'), 'keterangan': r.get('keterangan', '')} for r in calon]
        d2, _ = model.tanya(prompt_p2(ringkas), imej=p, jenis='object',
                            konteks=f'L3:{uid}:P2:p{h}')
        for r in d2.get('rajah', []):
            if not isinstance(r, dict):
                continue
            r2 = dict(r)
            r2['halaman'] = h
            r2['_imej'] = p
            rajah.append(r2)
    if not rajah:
        rajah = rajah_p1

    # P3 — teks math / sel jadual kabur + jadual HTML (semua halaman unit)
    d3, _ = model.tanya(prompt_p3(teks_ba), imej=[p for _, _, p in imej_list],
                        jenis='object', konteks=f'L3:{uid}:P3')
    p3 = d3 if isinstance(d3, dict) else {}

    tanda_gambar_jadual(rajah)

    # L3 teks -> HTML+KaTeX per halaman (json sahaja)
    d_html, meta_html = model.tanya(prompt_l3(teks_ba, rajah, p3, halaman),
                                    jenis='object', konteks=f'L3:{uid}:L3')
    html = d_html.get('html', '') if isinstance(d_html, dict) else ''
    if not html:
        raise RuntimeError('model L3 tidak beri html')
    kandungan = pecah_section(html, halaman)

    # crop rajah (bukan jadual -> imej; jadual -> HTML)
    keluar_rajah = os.path.join(CFG['rajah_dir'], src, stem, folder)
    senarai_rajah = []
    for i, r in enumerate(rajah, 1):
        jenis = str(r.get('jenis') or 'rajah_lain').lower().replace(' ', '_')
        rid = f'r{i:02d}'
        p = r.get('_imej') or imej_utama
        dim = magick(p, '-format', '%w %h', 'info:').split()
        w, h = int(dim[0]), int(dim[1])
        kotak = kotak_piksel(r.get('bbox') or [], w, h)
        item = {'id': rid, 'jenis': jenis, 'tindih': bool(r.get('tindih')),
                'bbox': r.get('bbox'), 'halaman': r.get('halaman', halaman[0])}
        if r.get('_sama_jadual'):
            pat = re.compile(r'<figure\b[^>]*data-rajah=["\']' + re.escape(rid) +
                             r'["\'][^>]*>\s*(?:</figure>)?', re.I)
            for hp in kandungan:
                kandungan[hp] = pat.sub('', kandungan[hp])
            item['jenis'] = 'jadual'
            item['fail'] = None
            item['nota'] = 'sama_dengan_' + r['_sama_jadual']
            senarai_rajah.append(item)
            continue
        if jenis == 'jadual':
            item['fail'] = None
        elif kotak:
            os.makedirs(keluar_rajah, exist_ok=True)
            fail = os.path.join(keluar_rajah, rid + '.png')
            tmp = fail + f'.tmp-{os.getpid()}.png'
            try:
                magick(p, '-crop', f'{kotak[2]}x{kotak[3]}+{kotak[0]}+{kotak[1]}',
                       '+repage', '-quality', str(CFG['kualiti']), tmp)
                os.replace(tmp, fail)
            finally:
                if os.path.exists(tmp):
                    try:
                        os.remove(tmp)
                    except OSError:
                        pass
            item['fail'] = os.path.relpath(fail, AKAR)
            item['_kotak'] = kotak
        else:
            item['fail'] = None
            item['nota'] = 'bbox_tidak_sah'
        senarai_rajah.append(item)

    # placeholder bagi item tanpa fail (jadual HTML / bbox tidak sah) dibuang
    for item in senarai_rajah:
        if item.get('fail'):
            continue
        pat = re.compile(r'<figure\b[^>]*data-rajah=["\']' + re.escape(item['id']) +
                         r'["\'][^>]*>\s*</figure>', re.I)
        for hp in kandungan:
            kandungan[hp] = pat.sub('', kandungan[hp])

    # pastikan placeholder wujud untuk setiap rajah berfail (dalam section halaman itu)
    for item in senarai_rajah:
        if not item.get('fail'):
            continue
        tag = f'data-rajah="{item["id"]}"'
        if not any(tag in isi for isi in kandungan.values()):
            hp = item.get('halaman')
            if hp not in kandungan:
                hp = halaman[0]
            kandungan[hp] = kandungan[hp] + f'\n<figure data-rajah="{item["id"]}"></figure>'
    html_final = '\n'.join(
        f'<section data-halaman="{h}">{kandungan[h]}</section>' for h in halaman)

    folder_teks = os.path.join(CFG['teks_dir'], src, stem, folder)
    os.makedirs(folder_teks, exist_ok=True)
    simpan = {
        'unit_id': uid, 'kertas': row['kertas'], 'jenis_kertas': row['jenis'],
        'halaman': halaman, 'html': html_final, 'rajah': senarai_rajah,
        'p3': p3, 'ocr_teks': teks_ocr,
        'ocr_halaman': [{'halaman': h, 'teks': t} for h, t in halaman_teks],
        'model': meta_html.get('model'),
    }
    fail_json = os.path.join(folder_teks, 'unit.json')
    metrik.tulis_atomik(fail_json, json.dumps(simpan, ensure_ascii=False, indent=1))
    metrik.tulis_atomik(os.path.join(folder_teks, 'unit.html'), html_final + '\n')
    return {
        'unit_id': uid,
        'fail_html': os.path.relpath(fail_json, AKAR),
        'langkah': 'L3',
        'rajah': ';'.join(f"{r['id']}:{r['jenis']}:{r.get('fail') or '-'}" for r in senarai_rajah),
        'model': meta_html.get('model'),
        'masa': meta_html.get('masa'),
        'nota': ';'.join(filter(None, [
            'p1=' + str(len(rajah_p1)), 'rajah=' + str(len(rajah)),
            'p3_kabur=' + str(len(p3.get('pembetulan', []))),
            'jadual=' + ('ya' if p3.get('jadual_html') else 'tidak'),
            'halaman=' + ','.join(str(h) for h in halaman),
        ])),
        'worker': model.CFG['worker'],
    }


def fail_json_unit(row):
    bagian = row['kertas'].split('/', 1)
    src, stem = bagian[0], os.path.splitext(bagian[1])[0]
    return os.path.join(CFG['teks_dir'], src, stem, nama_folder(row['unit_id']), 'unit.json')


def baca_log_unit():
    if not os.path.exists(CFG['log']):
        return {}
    with open(CFG['log'], newline='', encoding='utf-8') as f:
        return {r['unit_id']: r for r in csv.DictReader(f) if r.get('unit_id')}


def input_masa(row):
    """Masa input terbaharu untuk unit ini (imej asal + OCR digunakan)."""
    v5 = ocr_v5_lulus()
    bagian = row['kertas'].split('/', 1)
    src, stem = bagian[0], os.path.splitext(bagian[1])[0]
    rep = []
    imej_rel = [x[len('imej/'):] if x.startswith('imej/') else x
                for x in row['imej'].split(';') if x.strip()]
    for h, rel in zip(halaman_senarai(row['imej']), imej_rel):
        rep.append(os.path.join(CFG['imej_dir'], rel))
        rep.append(os.path.join(CFG['ocr_dir'], src, 'soalan', stem, f'p-{h:04d}.txt'))
        if f'{src}/{stem}/p{h:02d}.jpg' in v5:
            rep.append(os.path.join(CFG['ocr_v5_dir'], src, 'soalan', stem, f'p-{h:04d}.txt'))
    return max((os.path.getmtime(p) for p in rep if os.path.exists(p)), default=0)


def unit_siap(row, log_map):
    r = log_map.get(row['unit_id'])
    if not r or not str(r.get('fail_html', '')).strip():
        return False
    if str(r.get('nota', '')).startswith('gagal'):
        return False
    fp = fail_json_unit(row)
    if not os.path.exists(fp):
        return False
    if os.path.getmtime(fp) < input_masa(row):
        return False
    # skema baharu: unit.json mesti ada ocr_halaman + section per halaman
    try:
        with open(fp, encoding='utf-8') as f:
            data = json.load(f)
    except Exception:
        return False
    halaman = data.get('halaman') or []
    ocr = data.get('ocr_halaman')
    if not halaman or not isinstance(ocr, list):
        return False
    hs = {int(x.get('halaman')) for x in ocr if isinstance(x, dict) and x.get('halaman') is not None}
    if hs != set(int(h) for h in halaman):
        return False
    jumpa = [int(h) for h in re.findall(r'<section\b[^>]*data-halaman=["\']?(\d+)', data.get('html', ''))]
    if sorted(jumpa) != sorted(int(h) for h in halaman) or len(jumpa) != len(halaman):
        return False
    return True


def pilih(rows, args):
    if args.unit:
        set_id = set(args.unit)
        ada = {r['unit_id'] for r in rows}
        hilang = [u for u in args.unit if u not in ada]
        if hilang:
            raise SystemExit('unit_id tidak dijumpai: ' + ', '.join(hilang))
        rows = [r for r in rows if r['unit_id'] in set_id]
    elif args.kertas:
        pola = re.compile(r'(?<![0-9A-Za-z])' + re.escape(args.kertas))
        rows = [r for r in rows if pola.search(r['kertas'])]
    elif not args.semua:
        raise SystemExit('pilih --unit, --kertas, atau --semua')
    if args.had:
        rows = rows[:args.had]
    return rows


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--unit', action='append', default=[], help='unit_id tepat (boleh ulang)')
    ap.add_argument('--kertas', help='tapis nama kertas')
    ap.add_argument('--had', type=int, default=0)
    ap.add_argument('--semua', action='store_true', help='semua unit bank')
    ap.add_argument('--paksa', action='store_true', help='ulang walaupun siap (perlu --unit)')
    args = ap.parse_args()
    if args.paksa and not args.unit:
        raise SystemExit('--paksa hanya dibenarkan dengan --unit tersenarai')
    print('L3 CFG:', {k: CFG[k] for k in ('unit_csv', 'teks_dir', 'rajah_dir', 'log')}, flush=True)
    print('Model CFG:', {k: model.CFG[k] for k in ('model_free', 'model_bayar', 'cache',
                                                   'worker')}, flush=True)
    with open(CFG['unit_csv'], newline='', encoding='utf-8') as f:
        rows = list(csv.DictReader(f))
    pilihan = pilih(rows, args)
    log_map = baca_log_unit()
    for r in pilihan:
        if not args.paksa and unit_siap(r, log_map):
            print('[LANGKAU]', r['unit_id'], flush=True)
            continue
        try:
            b = bina_unit(r, rows)
            print('[OK]', b['unit_id'], '| rajah:', b['rajah'] or '-', '|', b['nota'], flush=True)
        except Exception as e:
            b = {'unit_id': r['unit_id'], 'fail_html': '', 'langkah': 'L3',
                 'rajah': '', 'model': '', 'masa': '', 'nota': 'gagal: ' + str(e)[-160:],
                 'worker': model.CFG['worker']}
            print('[GAGAL]', r['unit_id'], b['nota'], flush=True)
        metrik.tambah_log(CFG['log'], [b], LAJUR_LOG, kunci='unit_id')
        log_map[r['unit_id']] = b
    print('siap:', CFG['log'], len(pilihan), 'unit dipilih')


if __name__ == '__main__':
    main()
