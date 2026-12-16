#!/usr/bin/env python3
"""L4a — banding imej asal vs render HTML+KaTeX untuk SETIAP halaman unit.

    python3 alat/umum/l4a_semak.py --unit 'spmpaper:MATEMATIK K2 MPSM JOHOR-2024#6'
    python3 alat/umum/l4a_semak.py --kertas MPSM --had 2
    python3 alat/umum/l4a_semak.py --semua

Sisi kiri = imej ASAL bank/imej/<rel> (bukan hasil L2/bersih).
Setiap halaman: section HTML dirender chromium (tinggi diukur dari DOM,
tiada clipping) -> gabung kiri asal / kanan render -> model L4a -> semakan
nombor halaman itu. Keputusan unit: semua halaman lulus, skor = minimum.
Fail sementara berada dalam direktori unit (unik per unit/pekerja), bukan
fail global /tmp/opencode.
Output: kerja/umum/l4a.csv; gambar kerja/umum/l4a/<unit>/render-pNN.png,
banding-pNN.png.
Resume: log LULUS + banding semua halaman wujud + tidak lebih lama daripada
input unit (unit.json + imej asal) -> langkau.
--paksa hanya dibenarkan dengan --unit tersenarai.
"""
import argparse
import base64
import csv
import html as htmllib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import metrik
import model
from l4_semak import buang_kaki, nombor_rajah

AKAR = model.AKAR
CFG = {
    'unit_csv': os.environ.get('L4A_UNIT_CSV', os.path.join(AKAR, 'bank/unit.csv')),
    'teks_dir': os.environ.get('L3_TEKS_DIR', os.path.join(AKAR, 'kerja/umum/teks')),
    'imej_dir': os.environ.get('IMEJ_DIR', os.path.join(AKAR, 'bank/imej')),
    'katex_dir': os.environ.get('L4A_KATEX_DIR', os.path.join(AKAR, 'kerja/umum/katex/dist')),
    'keluar_dir': os.environ.get('L4A_KELUAR_DIR', os.path.join(AKAR, 'kerja/umum/l4a')),
    'log': os.environ.get('L4A_LOG', os.path.join(AKAR, 'kerja/umum/l4a.csv')),
    'chromium': os.environ.get('L4A_CHROMIUM', 'chromium'),
    'lebar': int(os.environ.get('L4A_LEBAR', '900')),
    'tinggi_min': int(os.environ.get('L4A_TINGGI_MIN', '400')),
    'tinggi_maks': int(os.environ.get('L4A_TINGGI_MAKS', '60000')),
    'pad_tinggi': int(os.environ.get('L4A_PAD_TINGGI', '40')),
    'skor_lulus': float(os.environ.get('L4A_SKOR_LULUS', '0.85')),
    'tunggu_ms': os.environ.get('L4A_TUNGGU_MS', '5000'),
    'tinggi_banding': int(os.environ.get('L4A_TINGGI_BANDING', '1000')),
    'maks_teks': int(os.environ.get('L4A_MAKS_TEKS', '12000')),
    'tmp_dir': os.environ.get('L4A_TMP_DIR', '/tmp/opencode'),
}
LAJUR = ['unit_id', 'l4a_lulus', 'skor', 'halaman', 'tindakan', 'isu',
         'nombor_hilang', 'nombor_baharu', 'model', 'gambar_banding', 'nota',
         'worker']
POLA_SECTION = re.compile(
    r'<section\b[^>]*\bdata-halaman=["\']?(\d+)["\']?[^>]*>(.*?)</section>', re.S | re.I)


def magick(*args):
    r = subprocess.run(['magick', *args], capture_output=True, text=True)
    if r.returncode != 0:
        raise RuntimeError((r.stderr or '').strip()[-200:])
    return r.stdout.strip()


def nama_folder(unit_id):
    return re.sub(r'[^A-Za-z0-9#-]+', '-', unit_id).strip('-')


def cari_json(row):
    bagian = row['kertas'].split('/', 1)
    src, stem = bagian[0], os.path.splitext(bagian[1])[0]
    folder = nama_folder(row['unit_id'])
    p = os.path.join(CFG['teks_dir'], src, stem, folder, 'unit.json')
    return p if os.path.exists(p) else None


def halaman_rel(row):
    return [x[len('imej/'):] if x.startswith('imej/') else x
            for x in row['imej'].split(';') if x.strip()]


def imej_asal(row, halaman):
    """Peta halaman -> imej asal bank/imej (kebenaran visual L4a)."""
    peta = {}
    for rel in halaman_rel(row):
        no = int(re.sub(r'\D', '', os.path.splitext(os.path.basename(rel))[0]) or 0)
        p = os.path.join(CFG['imej_dir'], rel)
        if no and os.path.exists(p):
            peta[no] = p
    for h in halaman:
        if h not in peta:
            return None, h
    return peta, None


def data_uri(p):
    mime = 'image/png' if p.lower().endswith('.png') else 'image/jpeg'
    with open(p, 'rb') as f:
        return f'{mime};base64,{base64.b64encode(f.read()).decode()}'


def html_penuh(data, html_isi=None):
    katex = CFG['katex_dir']
    css = os.path.join(katex, 'katex.min.css')
    js = os.path.join(katex, 'katex.min.js')
    auto = os.path.join(katex, 'contrib', 'auto-render.min.js')
    isi = data.get('html', '') if html_isi is None else html_isi
    rajah = {r['id']: r for r in data.get('rajah', [])}
    for rid, r in rajah.items():
        fail = r.get('fail')
        gambar = ''
        if fail and os.path.exists(os.path.join(AKAR, fail)):
            gambar = f'<img src="data:{data_uri(os.path.join(AKAR, fail))}" alt="{rid}">'
        isi = re.sub(r'<figure[^>]*data-rajah=["\']' + re.escape(rid) + r'["\'][^>]*>\s*</figure>',
                     f'<figure class="rajah">{gambar}</figure>', isi)
    css_uri = 'file://' + os.path.abspath(css)
    return f"""<!doctype html>
<html lang="ms"><head><meta charset="utf-8"><title>H=0</title>
<link rel="stylesheet" href="{css_uri}">
<style>
body {{ font-family: Arial, Helvetica, sans-serif; font-size: 18px; line-height: 1.5;
       max-width: 820px; margin: 24px auto; padding: 0 16px; color:#111; }}
p {{ margin: 0 0 12px; }}
table {{ border-collapse: collapse; margin: 10px 0; }}
td, th {{ border: 1px solid #333; padding: 4px 8px; }}
figure.rajah {{ margin: 12px 0; }}
figure.rajah img {{ max-width: 100%; height: auto; }}
.katex-display {{ margin: 10px 0; }}
</style>
<script src="file://{os.path.abspath(js)}"></script>
<script src="file://{os.path.abspath(auto)}"></script>
</head><body>
{isi}
<script>
if (window.renderMathInElement) {{
  renderMathInElement(document.body, {{
    delimiters: [{{left:"\\\\[",right:"\\\\]",display:true}},
                 {{left:"\\\\(",right:"\\\\)",display:false}}],
    throwOnError: false
  }});
}}
document.title = 'H=' + Math.ceil(Math.max(
  document.body.scrollHeight, document.body.offsetHeight,
  document.documentElement.scrollHeight));
</script>
</body></html>
"""


def _chromium_base(profil):
    return [CFG['chromium'], '--headless=new', '--disable-gpu', '--hide-scrollbars',
            '--no-first-run', '--no-default-browser-check',
            '--user-data-dir=' + profil,
            '--virtual-time-budget=' + CFG['tunggu_ms']]


def render_chromium(html_penuh_teks, keluar_png):
    os.makedirs(CFG['tmp_dir'], exist_ok=True)
    os.makedirs(os.path.dirname(keluar_png), exist_ok=True)
    tmp = tempfile.mkdtemp(prefix='l4a-', dir=CFG['tmp_dir'])
    tmp_png = keluar_png + f'.tmp-{os.getpid()}.png'
    try:
        fail_html = os.path.join(tmp, 'index.html')
        with open(fail_html, 'w', encoding='utf-8') as f:
            f.write(html_penuh_teks)
        url = 'file://' + os.path.abspath(fail_html)
        # 1) ukur tinggi kandungan sebenar selepas KaTeX
        cmd_ukur = _chromium_base(os.path.join(tmp, 'profil-ukur')) + [
            '--window-size=%d,%d' % (CFG['lebar'], CFG['tinggi_min']),
            '--dump-dom', url]
        r = subprocess.run(cmd_ukur, capture_output=True, text=True, timeout=120)
        m = re.search(r'<title>H=(\d+)</title>', r.stdout or '')
        tinggi = int(m.group(1)) if m else 0
        if r.returncode != 0 or tinggi <= 0:
            raise RuntimeError('chromium gagal ukur tinggi: ' +
                               ((r.stderr or r.stdout or '')[-200:]).strip())
        tinggi_view = max(CFG['tinggi_min'], tinggi + CFG['pad_tinggi'])
        if tinggi_view > CFG['tinggi_maks']:
            raise RuntimeError(f'tinggi_kandungan_melebihi_had:{tinggi}>{CFG["tinggi_maks"]}')
        # 2) render penuh setinggi kandungan (tiada clipping viewport)
        if os.path.exists(tmp_png):
            os.remove(tmp_png)
        cmd_gambar = _chromium_base(os.path.join(tmp, 'profil-gambar')) + [
            '--window-size=%d,%d' % (CFG['lebar'], tinggi_view),
            '--screenshot=' + tmp_png, url]
        r = subprocess.run(cmd_gambar, capture_output=True, text=True, timeout=120)
        if r.returncode != 0 or not os.path.exists(tmp_png) or os.path.getsize(tmp_png) == 0:
            raise RuntimeError('chromium gagal: ' + ((r.stderr or r.stdout or '')[-200:]).strip())
        os.replace(tmp_png, keluar_png)
        return tinggi
    finally:
        if os.path.exists(tmp_png):
            try:
                os.remove(tmp_png)
            except OSError:
                pass
        shutil.rmtree(tmp, ignore_errors=True)


def nombor_set(teks):
    # "5 500" / "5\,500" (pemisah ribuan ruang/LaTeX) == "5500"; jangan gabung
    # dua nombor berasingan seperti "50 60"
    teks = teks or ''
    teks = re.sub(r'(?<!\d)(\d{1,3})(?:\\[,;:! ]|~)[ \u00a0]*(\d{3})(?!\d)', r'\1\2', teks)
    teks = re.sub(r'(?<!\d)(\d{1,3})[ \u00a0\u2009\u202f](\d{3})(?!\d)', r'\1\2', teks)
    return {x for x in re.findall(r'\d+(?:[.,]\d+)?', teks) if x}


def teks_dari_html(html):
    s = re.sub(r'<script.*?</script>', ' ', html, flags=re.S | re.I)
    s = re.sub(r'<style.*?</style>', ' ', s, flags=re.S | re.I)
    s = re.sub(r'<[^>]+>', ' ', s)
    return htmllib.unescape(s)


def prompt_l4a(html_teks, h, jumlah):
    return (
        f"Engkau pemeriksa ketepatan. Imej kiri = imej asal halaman {h} ({h} daripada {jumlah}) "
        "soalan Matematik SPM; imej kanan = hasil render HTML+KaTeX halaman yang sama "
        "(gambar rajah di-crop dari asal). "
        "Banding kandungan soalan: teks, nombor, simbol matematik, jadual dan rajah. "
        "Abaikan perbezaan susun atur, saiz huruf, header/kaki halaman (SULIT, kod kertas, "
        "hak cipta), watermark/promo/'Lihat halaman sebelah', dan ruang jawapan yang memang "
        "tidak disalin ke HTML. Jika teks/nombor HTML sama dengan yang tercetak dalam imej "
        "(termasuk typo atau percanggahan asal kertas), JANGAN senaraikan sebagai isu. "
        "Senaraikan isu ketara sahaja (nilai/simbol hilang, salah baca, rajah salah). "
        "Skor 0.0-1.0 (1.0 = tepat). "
        "Balas JSON sahaja: "
        '{"skor_ketepatan":0.95,"lulus":true,"isu":[],"rajah_sama":true}\n\n'
        "TEKS HTML:\n" + html_teks[:CFG['maks_teks']]
    )


def pecah_section(html):
    jumpa = POLA_SECTION.findall(html or '')
    no = [int(h) for h, _ in jumpa]
    if len(no) != len(set(no)):
        return None
    return {int(h): isi for h, isi in jumpa}


def schemas_sah(data):
    halaman = [int(x) for x in (data.get('halaman') or []) if str(x).strip()]
    ocr = data.get('ocr_halaman')
    peta_sec = pecah_section(data.get('html', ''))
    if not halaman or not isinstance(ocr, list) or not peta_sec:
        return None, None, None
    if sorted(peta_sec) != sorted(halaman):
        return None, None, None
    peta_ocr = {}
    for x in ocr:
        if isinstance(x, dict) and x.get('halaman') is not None:
            peta_ocr[int(x['halaman'])] = x.get('teks', '')
    if sorted(peta_ocr) != sorted(halaman):
        return None, None, None
    return halaman, peta_sec, peta_ocr


def banding_halaman(asal_png, render_png, keluar_png, h):
    base = os.path.join(os.path.dirname(keluar_png),
                        f'.tmp-{os.getpid()}-p{h:02d}')
    kiri, kanan, kosong = base + '-kiri.png', base + '-kanan.png', base + '-gap.png'
    tmp_out = base + '-banding.png'
    try:
        magick(asal_png, '-resize', f'x{CFG["tinggi_banding"]}', kiri)
        magick(render_png, '-background', 'white', '-flatten', '-bordercolor', 'white',
               '-border', '8', '-fuzz', '3%', '-trim', '+repage',
               '-resize', f'x{CFG["tinggi_banding"]}', kanan)
        tinggi = int(magick(kanan, '-format', '%h', 'info:'))
        magick('-size', f'20x{tinggi}', 'xc:white', kosong)
        magick(kiri, kosong, kanan, '+append', tmp_out)
        os.replace(tmp_out, keluar_png)
    finally:
        for p in (kiri, kanan, kosong, tmp_out):
            if os.path.exists(p):
                try:
                    os.remove(p)
                except OSError:
                    pass


def semak_unit(row):
    fail_json = cari_json(row)
    if not fail_json:
        return {'unit_id': row['unit_id'], 'l4a_lulus': 0, 'skor': '', 'halaman': '',
                'tindakan': 'tiada_L3', 'isu': '', 'nombor_hilang': '',
                'nombor_baharu': '', 'model': '', 'gambar_banding': '',
                'nota': 'unit.json tiada — jalankan L3 dahulu',
                'worker': model.CFG['worker']}
    with open(fail_json, encoding='utf-8') as f:
        data = json.load(f)
    halaman, peta_sec, peta_ocr = schemas_sah(data)
    if not halaman:
        return {'unit_id': row['unit_id'], 'l4a_lulus': 0, 'skor': '', 'halaman': '',
                'tindakan': 'gagal', 'isu': '', 'nombor_hilang': '',
                'nombor_baharu': '', 'model': '', 'gambar_banding': '',
                'nota': 'skema_lama:unit.json tiada section/ocr_halaman — jalankan L3 semula',
                'worker': model.CFG['worker']}
    peta_asal, hilang_hal = imej_asal(row, halaman)
    if hilang_hal is not None:
        raise RuntimeError(f'imej_asal_tiada:p{hilang_hal}')
    folder = nama_folder(row['unit_id'])
    keluar = os.path.join(CFG['keluar_dir'], folder)
    os.makedirs(keluar, exist_ok=True)

    semua_lulus = True
    skor_pages = []
    isu_semua, hilang_semua, baharu_semua, nota = [], [], [], []
    banding_files, model_semua = [], []
    for h in halaman:
        sec = peta_sec[h]
        render_png = os.path.join(keluar, f'render-p{h:02d}.png')
        render_chromium(html_penuh(data, sec), render_png)
        banding_png = os.path.join(keluar, f'banding-p{h:02d}.png')
        banding_halaman(peta_asal[h], render_png, banding_png, h)
        banding_files.append(os.path.relpath(banding_png, AKAR))

        html_teks = teks_dari_html(sec)
        asal_n = nombor_set(buang_kaki(peta_ocr.get(h, '')))
        html_n = nombor_set(buang_kaki(html_teks))
        rajah_n = nombor_rajah(data, h)
        hilang = sorted(asal_n - html_n - rajah_n)
        baharu = sorted(html_n - asal_n)
        if hilang:
            hilang_semua.append(f'p{h}:' + ','.join(hilang))
        if baharu:
            baharu_semua.append(f'p{h}:' + ','.join(baharu))

        prompt = prompt_l4a(html_teks, h, len(halaman))
        # Render/banding PNG dijana semula setiap larian (bytes boleh berbeza);
        # kunci cache mesti ikut input stabil: section HTML penuh + imej asal halaman.
        kunci = model.kunci_cache(prompt + '\n<!--SEC-->\n' + sec,
                                  [peta_asal[h]], 'l4a')
        d, meta = model.tanya(prompt, imej=banding_png, jenis='object',
                              cache_key=kunci,
                              konteks=f"L4a:{row['unit_id']}:p{h}" + str(len(banding_files)),
                              )
        model_semua.append(meta.get('model'))
        skor = float(d.get('skor_ketepatan', 0)) if isinstance(d, dict) else 0.0
        skor_pages.append(skor)
        isu = d.get('isu', []) if isinstance(d, dict) else []
        if isinstance(isu, str):
            isu = [isu]
        lulus_model = bool(d.get('lulus')) if isinstance(d, dict) else False
        if not lulus_model or skor < CFG['skor_lulus']:
            semua_lulus = False
        for x in isu:
            isu_semua.append(f'p{h}:{x}')
        if isinstance(d, dict) and not d.get('rajah_sama', True):
            nota.append(f'rajah_tidak_sama:p{h}')

    skor_min = min(skor_pages) if skor_pages else 0.0
    lulus = semua_lulus and skor_min >= CFG['skor_lulus']
    tindakan = 'LULUS' if lulus else 'semak_manusia'
    nota.insert(0, f'semua_halaman={len(halaman)}')
    if hilang_semua:
        nota.append('nombor_hilang_halaman=' + str(len(hilang_semua)))
    return {
        'unit_id': row['unit_id'],
        'l4a_lulus': 1 if lulus else 0,
        'skor': round(skor_min, 3),
        'halaman': ','.join(str(h) for h in halaman),
        'tindakan': tindakan,
        'isu': ' | '.join(map(str, isu_semua))[:500],
        'nombor_hilang': ';'.join(hilang_semua)[:300],
        'nombor_baharu': ';'.join(baharu_semua)[:300],
        'model': ';'.join(dict.fromkeys(m for m in model_semua if m)),
        'gambar_banding': ';'.join(banding_files),
        'nota': ';'.join(nota)[:300],
        'worker': model.CFG['worker'],
    }


def input_masa(row):
    bagian = row['kertas'].split('/', 1)
    src, stem = bagian[0], os.path.splitext(bagian[1])[0]
    folder = nama_folder(row['unit_id'])
    rep = [os.path.join(CFG['teks_dir'], src, stem, folder, 'unit.json')]
    for rel in halaman_rel(row):
        rep.append(os.path.join(CFG['imej_dir'], rel))
    return max((os.path.getmtime(p) for p in rep if os.path.exists(p)), default=0)


def unit_siap(row, log_map):
    r = log_map.get(row['unit_id'])
    if not r or str(r.get('l4a_lulus', '')) != '1' or r.get('tindakan') != 'LULUS':
        return False
    fail_json = cari_json(row)
    if not fail_json:
        return False
    try:
        with open(fail_json, encoding='utf-8') as f:
            data = json.load(f)
    except Exception:
        return False
    halaman, _, _ = schemas_sah(data)
    if not halaman:
        return False
    if str(r.get('halaman', '')).strip() != ','.join(str(h) for h in halaman):
        return False
    files = [x for x in str(r.get('gambar_banding', '')).split(';') if x.strip()]
    if len(files) != len(halaman):
        return False
    batas = input_masa(row)
    for relp in files:
        fp = relp if os.path.isabs(relp) else os.path.join(AKAR, relp)
        if not os.path.exists(fp) or os.path.getmtime(fp) < batas:
            return False
    return True


def baca_log_unit():
    fp = CFG['log'] if os.path.isabs(CFG['log']) else os.path.join(AKAR, CFG['log'])
    if not os.path.exists(fp):
        return {}
    with open(fp, newline='', encoding='utf-8') as f:
        return {r['unit_id']: r for r in csv.DictReader(f) if r.get('unit_id')}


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
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--unit', action='append', default=[])
    ap.add_argument('--kertas')
    ap.add_argument('--had', type=int, default=0)
    ap.add_argument('--semua', action='store_true')
    ap.add_argument('--paksa', action='store_true', help='ulang walaupun siap (perlu --unit)')
    args = ap.parse_args()
    if args.paksa and not args.unit:
        raise SystemExit('--paksa hanya dibenarkan dengan --unit tersenarai')
    print('L4a CFG:', {k: CFG[k] for k in ('unit_csv', 'teks_dir', 'imej_dir', 'keluar_dir',
                                           'log', 'skor_lulus', 'lebar', 'tinggi_min',
                                           'tinggi_maks')}, flush=True)
    print('Model CFG:', {k: model.CFG[k] for k in ('model_free', 'model_bayar', 'cache',
                                                   'worker')}, flush=True)
    fp_unit = CFG['unit_csv'] if os.path.isabs(CFG['unit_csv']) else os.path.join(AKAR, CFG['unit_csv'])
    with open(fp_unit, newline='', encoding='utf-8') as f:
        rows = list(csv.DictReader(f))
    pilihan = pilih(rows, args)
    log_map = baca_log_unit()
    for r in pilihan:
        if not args.paksa and unit_siap(r, log_map):
            print('[LANGKAU]', r['unit_id'], flush=True)
            continue
        try:
            b = semak_unit(r)
        except Exception as e:
            b = {'unit_id': r['unit_id'], 'l4a_lulus': 0, 'skor': '', 'halaman': '',
                 'tindakan': 'gagal', 'isu': '', 'nombor_hilang': '',
                 'nombor_baharu': '', 'model': '', 'gambar_banding': '',
                 'nota': str(e)[-200:], 'worker': model.CFG['worker']}
        metrik.tambah_log(CFG['log'], [b], LAJUR, kunci='unit_id')
        log_map[r['unit_id']] = b
        print('[' + b.get('tindakan', '?') + ']', b['unit_id'], '| skor', b.get('skor'),
              '|', b.get('isu', ''), '|', b.get('nota', ''), flush=True)
    print('siap:', CFG['log'], len(pilihan), 'unit dipilih', flush=True)


if __name__ == '__main__':
    main()
