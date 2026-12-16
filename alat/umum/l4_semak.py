#!/usr/bin/env python3
"""L4 — gerbang akhir dua laluan: lulus_imej | lulus_html | semak_manusia.

    python3 alat/umum/l4_semak.py --semua
    python3 alat/umum/l4_semak.py --kertas MPSM
    python3 alat/umum/l4_semak.py --unit 'spmpaper:...' --unit '...'

Pemutus per unit (selepas semua halaman dinilai; tiada laluan.csv baharu):
  LULUS_IMEJ = imej-panjang ok=1 + fail bukan kosong + bilangan halaman
               sepadan + setiap halaman lulus=1 atau ditebus PP-OCRv5
               lulus=1 (halaman B-gagal; teks lulus wujud).
  LULUS_HTML = unit.json skema per halaman + HTML/jadual/KaTeX/figure sah +
               nombor OCR per halaman ada dalam section halaman itu +
               L4a lulus semua halaman + skor >= ambang. Kegagalan L2
               sumber TIDAK menolak lulus_html.
  Selainnya: semak_manusia (atau terkecuali_sumber_tiada jika semua imej
  sumber unit tiada).
Output: kerja/umum/l4.csv (disimpan per unit secara atomik).
Resume: baris sedia ada dengan skema baharu dilangkau jika log tidak lebih
lama daripada input unit.
"""
import argparse
import csv
import json
import os
import re
import subprocess
import sys
import time
from html.parser import HTMLParser

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import metrik
import model

AKAR = model.AKAR
CFG = {
    'unit_csv': os.environ.get('L4_UNIT_CSV', os.path.join(AKAR, 'bank/unit-guna.csv')),
    'teks_dir': os.environ.get('L3_TEKS_DIR', os.path.join(AKAR, 'kerja/umum/teks')),
    'imej_dir': os.environ.get('IMEJ_DIR', os.path.join(AKAR, 'bank/imej')),
    'l2check': os.environ.get('L4_L2CHECK', os.path.join(AKAR, 'kerja/umum/l2-check.csv')),
    'l3log': os.environ.get('L3_LOG', os.path.join(AKAR, 'kerja/umum/l3.csv')),
    'l4alog': os.environ.get('L4A_LOG', os.path.join(AKAR, 'kerja/umum/l4a.csv')),
    'ocr_v5_csv': os.environ.get('L4_OCR_V5_CSV', os.path.join(AKAR, 'kerja/umum/ocr-v5.csv')),
    'ocr_v5_dir': os.environ.get('L3_OCR_V5_DIR', os.path.join(AKAR, 'kerja/ocr-v5')),
    'imej_panjang_csv': os.environ.get(
        'L4_IMEJ_PANJANG', os.environ.get('IMEJP_LOG', os.path.join(AKAR, 'kerja/umum/imej-panjang.csv'))),
    'log': os.environ.get('L4_LOG', os.path.join(AKAR, 'kerja/umum/l4.csv')),
    'skor_lulus': float(os.environ.get('L4A_SKOR_LULUS', '0.85')),
    'min_fail': int(os.environ.get('L4_MIN_FAIL', '400')),
    'tess_lang': os.environ.get('L4_TESS_LANG', 'eng'),
    'psm_rajah': os.environ.get('L4_PSM_RAJAH', '6'),
    'cadangan_ppocr': os.environ.get('L4_CADANGAN_PPOCR', 'ppocr_v5_atau_render'),
    'worker': os.environ.get('L4_WORKER', os.environ.get('UMUM_WORKER', '')),
}
LAJUR = ['unit_id', 'kertas', 'lulus_imej', 'lulus_html', 'l2_lulus', 'l3_ada',
         'l4a_lulus', 'skor', 'semakan', 'gagal', 'gagal_imej', 'gagal_html',
         'tindakan', 'nota', 'worker']

POLA_KAKI = re.compile(r'hak cipta|sulit|lihat halaman sebelah|kertas soalan ini|'
                       r'jangan buka|^\s*\d{4}/\d\s|\bMPSM\b|@', re.I)
POLA_SECTION = re.compile(
    r'<section\b[^>]*\bdata-halaman=["\']?(?P<h>\d+)["\']?[^>]*>(?P<isi>.*?)</section>',
    re.S | re.I)


def nama_folder(unit_id):
    return re.sub(r'[^A-Za-z0-9#-]+', '-', unit_id).strip('-')


def baca_csv(p):
    fp = p if os.path.isabs(p) else os.path.join(AKAR, p)
    if not os.path.exists(fp):
        return []
    with open(fp, newline='', encoding='utf-8') as f:
        return list(csv.DictReader(f))


def halaman_rel(row):
    return [x[len('imej/'):] if x.startswith('imej/') else x
            for x in row['imej'].split(';') if x.strip()]


def _num_halaman(rel):
    return int(re.sub(r'\D', '', os.path.splitext(os.path.basename(rel))[0]) or 0)


def teks_v5_wujud(rel):
    """Artifak teks PP-OCRv5 untuk halaman rel wujud dan bukan kosong."""
    bagian = rel.split('/')
    if len(bagian) < 3:
        return False
    src, stem, fail_hal = bagian[0], bagian[1], bagian[2]
    hal = _num_halaman(rel)
    p = os.path.join(CFG['ocr_v5_dir'], src, 'soalan', stem, f'p-{hal:04d}.txt')
    return os.path.exists(p) and os.path.getsize(p) > 0


def buang_kaki(teks):
    """Buang kaki halaman dan label rajah (baris OCR pendek) untuk semakan nombor."""
    baris = [b for b in (teks or '').splitlines()
             if len(b.strip()) >= 12 and not POLA_KAKI.search(b)]
    return '\n'.join(baris)


_NOMBOR_RAJAH_CACHE = {}


def nombor_rajah(data, halaman=None):
    """Nombor yang cuma ada dalam crop rajah (bukan jadual) — label paksi/
    ukuran dalam gambar; tidak sepatutnya muncul sebagai teks HTML."""
    keluar = set()
    for r in (data or {}).get('rajah', []) or []:
        if str(r.get('jenis') or '').lower() == 'jadual':
            continue
        if (halaman is not None and r.get('halaman') is not None
                and str(r.get('halaman')) != str(halaman)):
            continue
        fp = r.get('fail')
        if not fp:
            continue
        laluan = fp if os.path.isabs(fp) else os.path.join(AKAR, fp)
        if not os.path.exists(laluan):
            continue
        if laluan not in _NOMBOR_RAJAH_CACHE:
            try:
                out = subprocess.run(
                    ['tesseract', laluan, 'stdout', '-l', CFG['tess_lang'],
                     '--psm', CFG['psm_rajah']],
                    capture_output=True, text=True, timeout=30).stdout
            except Exception:
                out = ''
            _NOMBOR_RAJAH_CACHE[laluan] = out
        keluar |= nombor_set(_NOMBOR_RAJAH_CACHE[laluan])
    return keluar


def nombor_set(teks):
    # "5 500" / "5\,500" (pemisah ribuan ruang/LaTeX) == "5500"; jangan gabung
    # dua nombor berasingan seperti "50 60"
    teks = teks or ''
    teks = re.sub(r'(?<!\d)(\d{1,3})(?:\\[,;:! ]|~)[ \u00a0]*(\d{3})(?!\d)', r'\1\2', teks)
    teks = re.sub(r'(?<!\d)(\d{1,3})[ \u00a0\u2009\u202f](\d{3})(?!\d)', r'\1\2', teks)
    return {x for x in re.findall(r'\d+(?:[.,]\d+)?', teks) if x}


class SemakHTML(HTMLParser):
    """Kira tag jadual/figure dan kumpul placeholder data-rajah."""
    LANGKAP = {'table', 'tr', 'td', 'th', 'figure', 'p'}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.timbul = []
        self.seimbang = True
        self.rajah = []
        self.teks = []

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag in self.LANGKAP:
            self.timbul.append(tag)
        if tag == 'figure' and a.get('data-rajah'):
            self.rajah.append(a['data-rajah'])

    def handle_endtag(self, tag):
        if tag in self.LANGKAP:
            if self.timbul and self.timbul[-1] == tag:
                self.timbul.pop()
            else:
                self.seimbang = False

    def handle_data(self, data):
        self.teks.append(data)


def semak_html(html):
    p = SemakHTML()
    try:
        p.feed(html or '')
        p.close()
    except Exception as e:
        return {'sah': False, 'nota': 'parser: ' + str(e)[:80], 'placeholder': [], 'teks': ''}
    if p.timbul:
        p.seimbang = False
    buka_inline, tutup_inline = html.count('\\('), html.count('\\)')
    buka_disp, tutup_disp = html.count('\\['), html.count('\\]')
    katex = buka_inline == tutup_inline and buka_disp == tutup_disp
    return {'sah': p.seimbang and katex,
            'nota': '' if p.seimbang and katex else
                    f'tag={p.seimbang} katex={katex} ({buka_inline}/{tutup_inline},{buka_disp}/{tutup_disp})',
            'placeholder': p.rajah, 'teks': ' '.join(p.teks)}


def teks_html(html):
    return semak_html(html)['teks']


def pecah_section(html):
    peta = {}
    for m in POLA_SECTION.finditer(html or ''):
        h = int(m.group('h'))
        if h in peta:
            return None
        peta[h] = m.group('isi')
    return peta or None


def putus_imej(row, peta_log):
    """Pemutus laluan imej per unit. Pulangkan (lulus, senarai_sebab)."""
    gagal = []
    hals = halaman_rel(row)
    if not hals:
        gagal.append('tiada_imej')
    ip = (peta_log.get('panjang') or {}).get(row['unit_id'])
    if not ip:
        gagal.append('imej_panjang_tiada')
    else:
        if str(ip.get('ok', '')) != '1':
            gagal.append('imej_panjang_gagal')
        keluar = ip.get('keluar', '')
        fp = keluar if os.path.isabs(keluar) else os.path.join(AKAR, keluar)
        if not keluar or not os.path.exists(fp) or os.path.getsize(fp) == 0:
            gagal.append('imej_panjang_kosong')
        try:
            hal_ip = int(str(ip.get('halaman', '')).strip())
        except ValueError:
            hal_ip = -1
        if hal_ip != len(hals):
            gagal.append(f'imej_panjang_halaman:{hal_ip}!={len(hals)}')
    l2 = peta_log.get('l2') or {}
    v5 = peta_log.get('v5') or set()
    for rel in hals:
        r = l2.get(rel)
        if not r:
            gagal.append('l2check_tiada:' + rel)
            continue
        if str(r.get('lulus', '')).strip() == '1':
            continue
        if str(r.get('cadangan', '')).strip() == CFG['cadangan_ppocr'] and rel in v5:
            if teks_v5_wujud(rel):
                continue
            gagal.append('v5_teks_tiada:' + rel)
            continue
        cad = r.get('cadangan') or r.get('nota') or '?'
        gagal.append(f'halaman_gagal:{rel}:{cad}')
    return (not gagal), gagal


def semak_html_unit(row, data, l4a):
    """Semakan deterministik laluan HTML. Tidak bergantung pada L2."""
    gagal, nota = [], []
    if data is None:
        return ['l3_tiada'], '', []
    html = data.get('html', '')
    h = semak_html(html)
    isu = []
    if not html.strip():
        isu.append('html_kosong')
    if not h['sah']:
        isu.append('html_tidak_sah(' + (h['nota'] or '?') + ')')
    # rajah
    ph = set(h['placeholder'])
    for r in data.get('rajah', []):
        rid = r.get('id')
        if str(r.get('jenis') or '').lower() == 'jadual':
            continue
        fail = r.get('fail')
        if not fail:
            isu.append(f'rajah_{rid}_tiada_fail')
            continue
        fp = fail if os.path.isabs(fail) else os.path.join(AKAR, fail)
        if not os.path.exists(fp) or os.path.getsize(fp) < CFG['min_fail']:
            isu.append(f'rajah_{rid}_fail_kecil')
        elif rid not in ph:
            isu.append(f'rajah_{rid}_tiada_placeholder')
    wujud_id = {r.get('id') for r in data.get('rajah', [])}
    for rid in ph - wujud_id:
        isu.append(f'placeholder_{rid}_tiada_item')

    # skema per halaman + semakan nombor per halaman
    halaman = [int(x) for x in (data.get('halaman') or []) if str(x).strip()]
    ocr_h = data.get('ocr_halaman')
    peta_sec = pecah_section(html)
    if not halaman or not isinstance(ocr_h, list) or not peta_sec:
        isu.append('l3_skema_lama:tiada_section_atau_ocr_halaman')
    else:
        if sorted(peta_sec) != sorted(halaman):
            isu.append('l3_halaman_section_tidak_sepadan')
        peta_ocr = {}
        for x in ocr_h:
            if isinstance(x, dict) and x.get('halaman') is not None:
                peta_ocr[int(x['halaman'])] = x.get('teks', '')
        if sorted(peta_ocr) != sorted(halaman):
            isu.append('l3_halaman_ocr_tidak_sepadan')
        koreksi = set()
        for pb in (data.get('p3') or {}).get('pembetulan', []) or []:
            if isinstance(pb, dict):
                for k in ('asal', 'betul'):
                    koreksi |= nombor_set(str(pb.get(k, '')))
        for hal in halaman:
            asal = nombor_set(buang_kaki(peta_ocr.get(hal, ''))) - koreksi
            dalam = nombor_set(teks_html((peta_sec or {}).get(hal, '')))
            hilang = sorted(asal - dalam - nombor_rajah(data, hal),
                            key=lambda x: (len(x), x))
            if hilang:
                isu.append(f'p{hal}:nombor_hilang:' + ','.join(hilang[:12]))

    # L4a
    if not l4a:
        isu.append('l4a_tiada')
    else:
        if str(l4a.get('l4a_lulus', '')) != '1':
            isu.append('l4a')
        try:
            if float(l4a.get('skor', '')) < CFG['skor_lulus']:
                isu.append('l4a_skor')
        except (TypeError, ValueError):
            pass
        if halaman:
            h_l4a = [x.strip() for x in str(l4a.get('halaman', '')).split(',') if x.strip()]
            if sorted(h_l4a) != sorted(str(x) for x in halaman):
                isu.append('l4a_halaman_tidak_lengkap')
    if l4a.get('nota'):
        nota.append(l4a['nota'])
    return isu, ('OK' if not isu else 'GAGAL'), nota


def semak_unit(row, peta_log):
    gagal_imej_placeholder = []
    lulus_imej, gagal_imej = putus_imej(row, peta_log)

    hals = halaman_rel(row)
    l2 = peta_log.get('l2') or {}
    v5 = peta_log.get('v5') or set()

    def _l2_ok(rel, r):
        if not r:
            return None
        if str(r.get('lulus', '')).strip() == '1':
            return True
        if (str(r.get('cadangan', '')).strip() == CFG['cadangan_ppocr'] and rel in v5):
            return True
        return False

    nilai_h = [_l2_ok(rel, l2.get(rel)) for rel in hals]
    if not hals:
        l2_lulus = ''
    elif all(v is True for v in nilai_h):
        l2_lulus = '1'
    elif all(v is None for v in nilai_h):
        l2_lulus = ''
    else:
        l2_lulus = '0'

    bagian = row['kertas'].split('/', 1)
    src, stem = bagian[0], os.path.splitext(bagian[1])[0]
    folder = nama_folder(row['unit_id'])
    fail_json = os.path.join(CFG['teks_dir'], src, stem, folder, 'unit.json')
    data = None
    if os.path.exists(fail_json):
        try:
            with open(fail_json, encoding='utf-8') as f:
                data = json.load(f)
        except Exception:
            data = None
    l3_ada = '1' if data is not None else '0'
    l4a = (peta_log.get('l4a') or {}).get(row['unit_id'], {})
    gagal_html, semakan, nota_html = semak_html_unit(row, data, l4a)
    lulus_html = data is not None and not gagal_html

    sumber_tiada = bool(hals) and not any(
        os.path.exists(os.path.join(CFG['imej_dir'], rel)) for rel in hals)
    nota = [n for n in nota_html if n]
    if sumber_tiada:
        nota.append('terkecuali_sumber_tiada')

    if lulus_imej:
        tindakan = 'lulus_imej'
    elif lulus_html:
        tindakan = 'lulus_html'
    elif sumber_tiada:
        tindakan = 'terkecuali_sumber_tiada'
    else:
        tindakan = 'semak_manusia'
    gagal = ''
    if not lulus_imej and not lulus_html:
        gagal = ('imej[' + ';'.join(gagal_imej) + '] html[' +
                 ';'.join(gagal_html) + ']')[:400]
    return {
        'unit_id': row['unit_id'], 'kertas': row['kertas'],
        'lulus_imej': 1 if lulus_imej else 0,
        'lulus_html': 1 if lulus_html else 0,
        'l2_lulus': l2_lulus, 'l3_ada': l3_ada,
        'l4a_lulus': l4a.get('l4a_lulus', ''), 'skor': l4a.get('skor', ''),
        'semakan': semakan if data is not None else '',
        'gagal': gagal,
        'gagal_imej': ';'.join(gagal_imej)[:300],
        'gagal_html': ';'.join(gagal_html)[:300],
        'tindakan': tindakan,
        'nota': ';'.join(nota)[:300],
        'worker': CFG['worker'],
    }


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


def input_masa(row):
    bagian = row['kertas'].split('/', 1)
    src, stem = bagian[0], os.path.splitext(bagian[1])[0]
    folder = nama_folder(row['unit_id'])
    rep = [CFG['l2check'], CFG['l3log'], CFG['l4alog'], CFG['ocr_v5_csv'],
           CFG['imej_panjang_csv'],
           os.path.join(CFG['teks_dir'], src, stem, folder, 'unit.json')]
    for rel in halaman_rel(row):
        rep.append(os.path.join(CFG['imej_dir'], rel))
    return max((os.path.getmtime(p) for p in rep if os.path.exists(p)), default=0)


def baris_siap(r):
    return (isinstance(r, dict) and 'lulus_imej' in r and 'lulus_html' in r
            and bool(r.get('tindakan')))


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--unit', action='append', default=[])
    ap.add_argument('--kertas')
    ap.add_argument('--had', type=int, default=0)
    ap.add_argument('--semua', action='store_true')
    ap.add_argument('--paksa', action='store_true', help='ulang walaupun siap (perlu --unit)')
    args = ap.parse_args()
    if args.paksa and not args.unit:
        raise SystemExit('--paksa hanya dibenarkan dengan --unit tersenarai')
    print('L4 CFG:', {k: CFG[k] for k in ('unit_csv', 'teks_dir', 'imej_dir', 'l2check',
                                           'l3log', 'l4alog', 'imej_panjang_csv', 'log',
                                           'skor_lulus', 'worker')}, flush=True)
    rows = baca_csv(CFG['unit_csv'])
    peta_log = {
        'l3': {r['unit_id']: r for r in baca_csv(CFG['l3log'])},
        'l4a': {r['unit_id']: r for r in baca_csv(CFG['l4alog'])},
        'l2': {r.get('fail', ''): r for r in baca_csv(CFG['l2check'])},
        'v5': {r['fail'] for r in baca_csv(CFG['ocr_v5_csv'])
               if str(r.get('lulus', '')).strip() == '1' and r.get('fail')},
        'panjang': {r.get('unit_id') or r.get('fail'): r for r in baca_csv(CFG['imej_panjang_csv'])},
    }
    pilihan = pilih(rows, args)
    log_lama = {r['unit_id']: r for r in baca_csv(CFG['log']) if r.get('unit_id')}
    fp_log = CFG['log'] if os.path.isabs(CFG['log']) else os.path.join(AKAR, CFG['log'])
    log_masa = os.path.getmtime(fp_log) if os.path.exists(fp_log) else 0
    kira = {'lulus_imej': 0, 'lulus_html': 0, 'semak_manusia': 0,
            'terkecuali_sumber_tiada': 0, 'langkau': 0}
    for r in pilihan:
        lama = log_lama.get(r['unit_id'])
        if (not args.paksa and baris_siap(lama) and log_masa >= input_masa(r)):
            kira['langkau'] += 1
            print('[LANGKAU]', r['unit_id'], lama.get('tindakan'), flush=True)
            continue
        b = semak_unit(r, peta_log)
        metrik.tambah_log(CFG['log'], [b], LAJUR, kunci='unit_id')
        log_lama[r['unit_id']] = b
        kira[b['tindakan']] = kira.get(b['tindakan'], 0) + 1
        print('[' + b['tindakan'].upper() + ']', b['unit_id'],
              '| lulus_imej=' + str(b['lulus_imej']),
              'lulus_html=' + str(b['lulus_html']),
              '| gagal:', b['gagal'] or '-', flush=True)
    print('ringkasan:', kira, '| siap:', CFG['log'], len(pilihan), 'baris', flush=True)


if __name__ == '__main__':
    main()
