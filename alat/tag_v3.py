#!/usr/bin/env python3
"""Enjin penandaan v3: pecahan markah per bab + gerbang jumlah markah + cache per unit.

    python3 alat/tag_v3.py --had 200                 # semua/had N unit
    python3 alat/tag_v3.py --mod pilot --had 200     # 200 unit berstrata (60+60+40+40)
    python3 alat/tag_v3.py --kertas Kedah --had 20   # tapis kertas pada sempadan kata
    python3 alat/tag_v3.py --ulang-gagal             # cuba semula unit status=gagal

Keluaran:
  kerja/v3/<sumber>/<stem>/<no>.json   cache per unit (boleh sambung)
  kerja/v3.csv                         gabungan semua entri cache
"""
import argparse
import csv
import json
import os
import random
import re
import sqlite3
import subprocess
import sys
import threading
import urllib.error
import urllib.request
import uuid
from queue import Queue

import yaml

ALAT = os.path.dirname(os.path.abspath(__file__))
AKAR = os.path.dirname(ALAT)
if ALAT not in sys.path:
    sys.path.insert(0, ALAT)

import agih
import semak_petunjuk as SP
import tag_model as T

# Satu sumber konfigurasi: CLI flag > env var (TAGV3_*) > lalai CFG.
CFG = {
    'bab_csv': os.environ.get('TAGV3_BAB_CSV', f'{AKAR}/kerja/bab.csv'),
    'petunjuk': os.environ.get('TAGV3_PETUNJUK', f'{AKAR}/alat/petunjuk-math.yaml'),
    'prompt': os.environ.get('TAGV3_PROMPT', f'{AKAR}/alat/prompt-v3.txt'),
    'cache': os.environ.get('TAGV3_CACHE', f'{AKAR}/kerja/v3'),
    'keluar': os.environ.get('TAGV3_KELUAR', f'{AKAR}/kerja/v3.csv'),
    'model': os.environ.get('TAGV3_MODEL', T.MODEL),
    'sandaran': os.environ.get('TAGV3_SANDARAN', T.SANDARAN),
    'serentak': int(os.environ.get('TAGV3_SERENTAK', '4')),
    'had': int(os.environ.get('TAGV3_HAD', '0')),
    'cubaan': int(os.environ.get('TAGV3_CUBAAN', '3')),
    'had_aksara': int(os.environ.get('TAGV3_HAD_AKSARA', '2500')),
    'kepala_aksara': int(os.environ.get('TAGV3_KEPALA_AKSARA', '1700')),
    'ekor_aksara': int(os.environ.get('TAGV3_EKOR_AKSARA', '800')),
    'timeout': int(os.environ.get('TAGV3_TIMEOUT', '180')),
    'benih': int(os.environ.get('TAGV3_BENIH', '1449')),
    'calon_atas': int(os.environ.get('TAGV3_CALON_ATAS', '3')),
    'pilot_kuota': (60, 60, 40, 40),  # (buta, hampir_seri, t1_t3, objektif_kawalan)
    'nisbah_hampir_seri': float(os.environ.get('TAGV3_NISBAH_SERI', '0.65')),
    'min_aksara_pilot': int(os.environ.get('TAGV3_MIN_AKSARA_PILOT', '80')),
    'min_aksara_model': int(os.environ.get('TAGV3_MIN_AKSARA_MODEL', '80')),
    'min_aksara_kawalan': int(os.environ.get('TAGV3_MIN_AKSARA_KAWALAN', '200')),
    # Laluan API terus (tanpa harness CLI). TAGV3_API=1 menghidupkannya.
    'api': os.environ.get('TAGV3_API', ''),
    'api_base': os.environ.get('TAGV3_API_BASE', 'https://api.deepseek.com'),
    'api_model': os.environ.get('TAGV3_API_MODEL', 'deepseek-v4-flash'),
    'api_provider': os.environ.get('TAGV3_API_PROVIDER', 'deepseek'),
    'api_key_env': os.environ.get('TAGV3_API_KEY_ENV', 'DEEPSEEK_API_KEY'),
    'api_key_sumber': os.environ.get('TAGV3_API_KEY_SUMBER',
                                     '~/.local/share/opencode/auth.json'),
    # Kredensial OAuth OpenCode Go disimpan dalam DB OpenCode, bukan auth.json.
    'api_db': os.environ.get('TAGV3_API_DB', '~/.local/share/opencode/opencode.db'),
    # Gateway Go menolak permintaan tanpa header ini ("MissingSessionID").
    'api_sesi': os.environ.get('TAGV3_API_SESI', ''),
    # `opencode run` menjana tajuk sesi melalui panggilan berbayar berasingan
    # (gpt-6-luna, ~$0.00019/unit). `--title` mematikan panggilan itu — diukur
    # 14 Dis: cache_write 1,502 & cost $0.00019 -> 0.
    'tajuk_cli': os.environ.get('TAGV3_TAJUK_CLI', 'tag v3'),
    'api_suhu': float(os.environ.get('TAGV3_API_SUHU', '0')),
    # 'none' = fikir mati. Diukur 14 Dis: fikir hidup 7,193 token output untuk satu
    # soalan; 'none' = 18 token, tag bab sama. 'low' masih 2,500-2,900 token.
    'api_reasoning': os.environ.get('TAGV3_API_REASONING', 'none'),
}

CSV_LAJUR = ['unit_id', 'kod_markah', 'kod_utama', 'kongsi', 'model', 'cubaan', 'status']


def muat_petunjuk(path):
    with open(path, encoding='utf-8') as f:
        return yaml.safe_load(f) or {}


def muat_bab_csv(path):
    with open(path, newline='', encoding='utf-8') as f:
        return list(csv.DictReader(f))


def senarai_bab_teks(data):
    return '\n'.join(f'{kod} = {v["nama"]}' for kod, v in data.items())


def potong_teks_had(teks):
    """Hadkan panjang teks soalan supaya prompt murah dan tidak terpotong di hujung.

    shortcut: jika teks > had_aksara, simpan kepala (1700) + ekor (800) agar
    sub-bahagian akhir dan `[N markah]` tetap sampai ke model.
    """
    t = teks.strip()
    if len(t) <= CFG['had_aksara']:
        return t
    k, e = CFG['kepala_aksara'], CFG['ekor_aksara']
    return t[:k] + '\n...[dipendekkan]...\n' + t[-e:]


# Halaman arahan/kulit kertas yang tersalah jadi "unit" oleh `agih.cari_permulaan()`.
# Unit begini tiada soalan sebenar: jangan tanya model — tanda `buang`.
PENANDA_ARAHAN = ('jangan buka', 'untuk pemeriksa', 'kegunaan untuk pemeriksa',
                  'arahan kepada calon', 'rumus matematik', 'rumus-rumus berikut',
                  'rumus berikut', 'mathematical formulae', 'sukatan dan geometri')
# Baris arahan yang tersalah dipotong jadi "soalan" (contoh `edu:1730-kertas-1#1..#5`).
PENANDA_SOALAN_PALSU = PENANDA_ARAHAN + (
    'modul ini', 'jawab semua soalan', 'tiap-tiap soalan', 'rajah yang mengiringi',
    'senarai rumus', 'anda dibenarkan menggunakan', 'kertas soalan ini',
    'jangan buka kertas',
    # Serpihan senarai rumus yang tersalah potong jadi "soalan" (18 unit v3).
    'isi padu kon', 'isi padu sfera', 'isipadu kon', 'faktor skala', 'jumlah bayaran balik',
    'volume of cone', 'volume of sphere', 'scale factor', 'total repayment', 'premium =',
    'serahkan kertas peperiksaan')


def _teks_halaman(hal, r, no):
    """Teks halaman untuk unit yang blok soalnya tidak dijumpai dalam `cari_permulaan()`.

    Pulang (teks, sumber): sumber 'arahan' bila halaman itu kulit/arahan, 'halaman'
    bila teks halaman dipakai, '' bila tiada teks langsung.
    """
    perkataan = agih.halaman_set(r['halaman'])
    teks_hal = '\n'.join(t for h, t in hal if h in perkataan).strip()
    if len(teks_hal) < CFG['min_aksara_model']:
        return teks_hal, ''
    rendah = teks_hal.lower()
    if any(m in rendah for m in PENANDA_ARAHAN):
        return teks_hal, 'arahan'
    # Mula dari nombor unit ini jika boleh, tamat sebelum nombor berikutnya.
    # Nombor soalan kadang dicetak "2." dan kadang hanya "2 " (OCR buang titik).
    def _corak(n):
        return re.compile(rf'(?:^|\n)[ \t]*{n}(?:[ \t]*[.)][ \t]|[ \t]+)')

    mula = _corak(no).search(teks_hal)
    if mula:
        baki = teks_hal[mula.start():]
        tamat = _corak(no + 1).search(baki[1:])
        if tamat:
            baki = baki[:tamat.start() + 1]
        return baki.strip(), 'halaman'
    return teks_hal, 'halaman'


def bina_indeks_teks(rows):
    """Peta unit_id -> teks penuh soalan merentas halaman (+ sumber teks).

    Guna `agih.cari_permulaan()` + `agih.gabung()` dahulu kerana `tag_model.teks_unit()`
    berhenti pada halaman pertama dan memotong sub-soalan K2 di halaman berikutnya.
    Jatuh balik ke `tag_model.teks_unit()`, kemudian ke teks halaman, jika nombor unit
    tiada dalam `starts` (nombor soalan gagal dikesan oleh OCR/sauh).
    """
    by_k = {}
    for r in rows:
        by_k.setdefault(r['kertas'], []).append(r)

    teks_peta, sumber_peta, tm_cache = {}, {}, {}
    for kertas, krows in by_k.items():
        src, nama = kertas.split('/', 1)
        stem = os.path.splitext(nama)[0]
        hal = agih.halaman_soalan(agih.teks_kertas(src, 'soalan', stem))
        blok_kertas = {}
        if hal:
            penuh, _ = agih.gabung(hal)
            starts = agih.cari_permulaan(hal)
            for idx, (pos, _, no) in enumerate(starts):
                tamat = starts[idx + 1][0] if idx + 1 < len(starts) else len(penuh)
                blok_kertas[no] = penuh[pos:tamat]

        peta_hal = {}
        for r in krows:
            no = int(r['unit_id'].rsplit('#', 1)[-1])
            for h in agih.halaman_set(r['halaman']):
                peta_hal.setdefault(h, set()).add(no)

        for r in krows:
            uid = r['unit_id']
            no = int(uid.rsplit('#', 1)[-1])
            txt = blok_kertas.get(no, '')
            sumber = 'blok' if txt else ''
            if not txt and hal:
                txt = T.teks_unit(src, stem, r['halaman'], tm_cache, no, peta_hal)
                sumber = 'blok' if txt else ''
            # Teks terlalu pendek = blok soalan gagal dipotong; guna teks halaman.
            if hal and len(txt.strip()) < CFG['min_aksara_model']:
                txt2, sumber2 = _teks_halaman(hal, r, no)
                if sumber2:
                    txt, sumber = txt2, sumber2
            teks_peta[uid] = txt
            sumber_peta[uid] = sumber
    return teks_peta, sumber_peta


def skor_calon_3(teks, data_petunjuk):
    """Pulangkan senarai [(kod, skor)] maksimum 3 teratas daripada `kira_skor`."""
    sc = SP.kira_skor(teks.lower(), data_petunjuk)
    return sorted(sc.items(), key=lambda x: (-x[1], x[0]))[:CFG['calon_atas']]


def format_petunjuk_pendek(calon):
    if not calon:
        return 'tiada'
    return ', '.join(f'{k}({v})' for k, v in calon)


def markah_sasaran(row):
    if row.get('jenis') == 'objektif':
        return 1
    try:
        return max(0, int(row.get('markah') or 0))
    except ValueError:
        return 0


def pilih_pilot(rows, teks_peta, data_petunjuk, benih):
    """Pilih 200 unit berstrata: 60 buta + 60 hampir seri + 40 T1-T3 + 40 objektif kawalan.

    shortcut: mengecualikan unit `len(txt) < 80` atau K2 `markah == 0` dari pilot
    supaya slot 200 unit menguji soalan sebenar (bukan halaman rumus/arahan).
    """
    rng = random.Random(benih)
    q_buta, q_seri, q_t13, q_obj = CFG['pilot_kuota']
    buta, hampir_seri, t13_campur, t13_tulen, obj_kaw = [], [], [], [], []

    for r in rows:
        uid = r['unit_id']
        txt = teks_peta.get(uid, '')
        if len(txt.strip()) < CFG['min_aksara_pilot']:
            continue
        ms = markah_sasaran(r)
        if r['jenis'] == 'subjektif' and ms == 0:
            continue

        sc = SP.kira_skor(txt.lower(), data_petunjuk)
        srt = sorted(sc.items(), key=lambda x: (-x[1], x[0]))
        if not srt:
            buta.append(r)
            continue

        top_k, top_v = srt[0]
        sec_v = srt[1][1] if len(srt) > 1 else 0
        if len(srt) >= 2 and sec_v >= CFG['nisbah_hampir_seri'] * top_v:
            hampir_seri.append(r)
        if 'T1-T3' in sc:
            if len(srt) >= 2:
                t13_campur.append(r)
            else:
                t13_tulen.append(r)
        if (r['jenis'] == 'objektif' and len(txt.strip()) >= CFG['min_aksara_kawalan']
                and len(srt) == 1 and top_k != 'T1-T3'):
            obj_kaw.append(r)

    dipilih, ada = [], set()

    def ambil(kolam, sasaran):
        rng.shuffle(kolam)
        kira = 0
        for r in kolam:
            if kira >= sasaran:
                break
            if r['unit_id'] not in ada:
                ada.add(r['unit_id'])
                dipilih.append(r)
                kira += 1
        return kira

    ambil(buta, q_buta)
    ambil(hampir_seri, q_seri)
    # Utamakan T1-T3 yang bercampur calon T4/T5 dahulu, baki daripada T1-T3 tulen.
    dapat_t13 = ambil(t13_campur, q_t13)
    if dapat_t13 < q_t13:
        ambil(t13_tulen, q_t13 - dapat_t13)
    ambil(obj_kaw, q_obj)

    sasaran_jumlah = sum(CFG['pilot_kuota'])
    if len(dipilih) < sasaran_jumlah:
        sisa = [r for r in rows if r['unit_id'] not in ada and len(teks_peta.get(r['unit_id'], '').strip()) >= CFG['min_aksara_pilot']]
        ambil(sisa, sasaran_jumlah - len(dipilih))
    return dipilih


def panggil_cli(model, teks_prompt):
    """Panggil `opencode run -m <model> --archived --format json` -> (teks, meta, ralat)."""
    try:
        r = subprocess.run(
            ['opencode', 'run', '-m', model, '--archived', '--format', 'json',
             '--title', CFG['tajuk_cli'], teks_prompt],
            capture_output=True, text=True, timeout=CFG['timeout']
        )
    except subprocess.TimeoutExpired:
        return None, {'panggilan': 1, 'input': 0, 'output': 0, 'reasoning': 0, 'cache_read': 0, 'cost': 0.0}, 'timeout'

    teks_bahagian = []
    meta = {'panggilan': 1, 'input': 0, 'output': 0, 'reasoning': 0, 'cache_read': 0, 'cost': 0.0}
    ada_event = False
    for baris in (r.stdout or '').splitlines():
        b = baris.strip()
        if not b.startswith('{'):
            continue
        try:
            ev = json.loads(b)
        except Exception:
            continue
        ada_event = True
        part = ev.get('part') or {}
        if ev.get('type') == 'text' and part.get('text'):
            teks_bahagian.append(part['text'])
        elif ev.get('type') == 'step_finish':
            tok = part.get('tokens') or {}
            meta['input'] += int(tok.get('input') or 0)
            meta['output'] += int(tok.get('output') or 0)
            meta['reasoning'] += int(tok.get('reasoning') or 0)
            meta['cache_read'] += int((tok.get('cache') or {}).get('read') or 0)
            meta['cost'] += float(part.get('cost') or 0.0)

    if r.returncode != 0 and not teks_bahagian:
        err = (r.stderr or r.stdout or 'gagal_cli').strip().replace('\n', ' ')
        return None, meta, f'cli:{err[-140:]}'
    keluaran = '\n'.join(teks_bahagian).strip() if ada_event else (r.stdout or '').strip()
    if not keluaran:
        return None, meta, 'output_kosong'
    return keluaran, meta, ''


def kos_kosong():
    return {'panggilan': 0, 'input': 0, 'output': 0, 'reasoning': 0,
            'cache_read': 0, 'cost': 0.0}


def kunci_api():
    """Kunci/sesi API: env var → auth.json → kredensial OAuth dalam DB OpenCode.

    Laluan `opencode-go` (gateway `https://opencode.ai/zen/go/v1`) guna token OAuth
    `integration_id=opencode` yang aktif; laluan DeepSeek guna kunci API platform.
    Tiada nilai dicetak.
    """
    if os.environ.get(CFG['api_key_env']):
        return os.environ[CFG['api_key_env']]
    try:
        d = json.load(open(os.path.expanduser(CFG['api_key_sumber']), encoding='utf-8'))
        e = d.get(CFG['api_provider']) or {}
        if isinstance(e, dict) and e.get('key'):
            return e['key']
    except Exception:
        pass
    try:
        con = sqlite3.connect(f'file:{os.path.expanduser(CFG["api_db"])}?mode=ro', uri=True)
        baris = con.execute(
            'select value from credential where integration_id = ? and active = 1 '
            'order by time_updated desc limit 1', (CFG['api_provider'],)).fetchone()
        con.close()
        if baris:
            d = json.loads(baris[0])
            return d.get('access') or d.get('key') or ''
    except Exception:
        pass
    return ''


def panggil_api(teks_prompt):
    """Panggil endpoint OpenAI-kompatibel terus: satu permintaan, tanpa tool/skill.

    Prompt soalan (~424 token) sahaja dihantar — tiada konteks harness OpenCode,
    yang dalam laluan CLI menambah median 17k token cache-read per unit.
    """
    kunci = kunci_api()
    if not kunci:
        return None, kos_kosong(), f'kunci_api_kosong ({CFG["api_key_env"]} / {CFG["api_provider"]})'
    badan = json.dumps({
        'model': CFG['api_model'],
        'messages': [{'role': 'user', 'content': teks_prompt}],
        'temperature': CFG['api_suhu'],
        'stream': False,
        **({'reasoning_effort': CFG['api_reasoning']} if CFG['api_reasoning'] else {}),
    }).encode('utf-8')
    req = urllib.request.Request(
        CFG['api_base'].rstrip('/') + '/chat/completions', data=badan,
        headers={'Content-Type': 'application/json', 'Authorization': f'Bearer {kunci}',
                 'x-opencode-session': CFG['api_sesi'] or f'ses_tagv3{uuid.uuid4().hex[:20]}',
                 'User-Agent': 'opencode/latest/cli'},
    )
    meta = kos_kosong()
    meta['panggilan'] = 1
    try:
        with urllib.request.urlopen(req, timeout=CFG['timeout']) as r:
            jawab = json.loads(r.read().decode('utf-8'))
    except urllib.error.HTTPError as e:
        pesan = ''
        try:
            pesan = e.read().decode('utf-8', 'replace')
        except Exception:
            pass
        return None, meta, f'http_{e.code}:{pesan[:120]}'.replace('\n', ' ')
    except Exception as e:
        return None, meta, f'api:{type(e).__name__}:{str(e)[:100]}'

    guna = jawab.get('usage') or {}
    cache = int(guna.get('prompt_cache_hit_tokens')
                or (guna.get('prompt_tokens_details') or {}).get('cached_tokens') or 0)
    masuk = int(guna.get('prompt_tokens') or 0)
    meta['input'] = max(masuk - cache, 0)
    meta['cache_read'] = cache
    meta['output'] = int(guna.get('completion_tokens') or 0)
    meta['reasoning'] = int((guna.get('completion_tokens_details') or {})
                            .get('reasoning_tokens') or 0)
    # Gateway Go melaporkan kos sebenar (list_cost) — guna untuk perakaunan.
    meta['cost'] = float((guna.get('opencode') or {}).get('list_cost') or 0.0)
    try:
        teks = (jawab['choices'][0]['message'].get('content') or '').strip()
    except Exception:
        return None, meta, 'bentuk_json_asing'
    if not teks:
        return None, meta, 'output_kosong'
    return teks, meta, ''


def panggil(model, teks_prompt):
    """Pilih laluan: API terus bila TAGV3_API=1, jika tidak CLI OpenCode."""
    if CFG['api'] == '1':
        return panggil_api(teks_prompt)
    return panggil_cli(model, teks_prompt)


def _cuba_loads(calon):
    try:
        return json.loads(calon)
    except Exception:
        pass
    # Pembaikan sintaks ringan: koma tergantung & petik tunggal pada kod/kunci.
    dibaiki = re.sub(r',\s*([}\]])', r'\1', calon)
    if '"' not in dibaiki and "'" in dibaiki:
        dibaiki = dibaiki.replace("'", '"')
    try:
        return json.loads(dibaiki)
    except Exception:
        return None


def urai_json(teks):
    """Selamatkan JSON daripada markdown fence, teks tambahan, atau dict tunggal."""
    if not teks:
        return None
    bersih = re.sub(r'```(?:json)?\s*', '', teks, flags=re.I).replace('```', '').strip()
    data = _cuba_loads(bersih)
    if data is not None:
        if isinstance(data, dict):
            return [data]
        if isinstance(data, list) and data and isinstance(data[0], dict):
            return data

    # Imbas calon [...] dan {...} dalam teks mentah.
    for pembuka, penutup in (('[', ']'), ('{', '}')):
        for m in re.finditer(re.escape(pembuka), bersih):
            for tamat in range(len(bersih), m.start(), -1):
                if bersih[tamat - 1] != penutup:
                    continue
                d = _cuba_loads(bersih[m.start():tamat])
                if isinstance(d, list) and d and isinstance(d[0], dict):
                    return d
                if isinstance(d, dict) and 'bahagian' in d:
                    return [d]
    return None


def sahkan_v3(data, no_sasaran, markah_cetak, kod_sah):
    """Gerbang (a)-(d): JSON sah, kod dalam 19 kod, jumlah markah tepat, kesan seri.

    shortcut: jika `markah_cetak == 0` (tiada markah tercetak dalam `bab.csv`),
    benarkan `sum(markah) >= 1`; jika senarai mempunyai 1 item sahaja, terima
    walau nilai `no` berbeza minor kerana satu panggilan = satu unit.
    """
    if not data:
        return None, 'json_tidak_sah'
    pilih = None
    for item in data:
        try:
            if int(item.get('no')) == int(no_sasaran):
                pilih = item
                break
        except Exception:
            continue
    if pilih is None and len(data) == 1:
        pilih = data[0]
    if not isinstance(pilih, dict):
        return None, f'tiada_no_{no_sasaran}'

    bhg = pilih.get('bahagian')
    if not isinstance(bhg, list) or not bhg:
        return None, 'bahagian_kosong'

    gabung = {}
    susunan = []
    for entri in bhg:
        if not (isinstance(entri, (list, tuple)) and len(entri) == 2):
            return None, f'entri_tidak_sah:{entri!r}'
        kod = str(entri[0] or '').strip().upper()
        if kod not in kod_sah:
            return None, f'kod_rekaan:{kod}'
        try:
            val = float(entri[1])
        except Exception:
            return None, f'markah_bukan_nombor:{entri[1]!r}'
        if val <= 0 or not val.is_integer():
            return None, f'markah_bukan_integer_positif:{entri[1]!r}'
        m_int = int(val)
        if kod not in gabung:
            susunan.append(kod)
        gabung[kod] = gabung.get(kod, 0) + m_int

    kod_markah = sorted([[k, gabung[k]] for k in susunan], key=lambda x: (-x[1], x[0]))
    jum = sum(m for _, m in kod_markah)
    if markah_cetak > 0 and jum != markah_cetak:
        return None, f'jumlah_markah:{jum}!={markah_cetak}'
    if markah_cetak == 0 and jum < 1:
        return None, 'jumlah_markah_sifar'

    maks_m = kod_markah[0][1]
    tertinggi = [k for k, m in kod_markah if m == maks_m]
    kongsi = round(maks_m / jum, 4)
    if len(tertinggi) > 1:
        status = 'seri'
        kod_utama = ';'.join(tertinggi)
    else:
        status = 'ok'
        kod_utama = tertinggi[0]

    return {
        'kod_markah': kod_markah,
        'kod_utama': kod_utama,
        'kongsi': kongsi,
        'status': status,
    }, ''


def prompt_pembaikan(no_unit, markah_cetak, output_asal, ralat, teks_pendek, kod_sah):
    sasaran = (f'tepat {markah_cetak}' if markah_cetak > 0
               else 'integer positif >= 1 mengikut sub-bahagian')
    kod_senarai = ', '.join(sorted(kod_sah))
    return (
        f'Output JSON anda sebelum ini ditolak oleh gerbang pengesahan.\n'
        f'Ralat: {ralat}\n'
        f'Keperluan wajib:\n'
        f'- JSON senarai sah sahaja, tiada teks lain atau blok kod.\n'
        f'- `no` mesti {no_unit}.\n'
        f'- Setiap kod mesti daripada 19 kod sah: {kod_senarai}\n'
        f'- Setiap markah mesti integer positif (>=1) dan jumlah markah MESTI {sasaran}.\n'
        f'Output asal anda:\n{output_asal[:600]}\n\n'
        f'Ringkasan soalan:\n{teks_pendek[:500]}\n\n'
        f'Balas JSON dibaiki sahaja: [{{"no":{no_unit},"bahagian":[["KOD",{max(1, markah_cetak)}]]}}]'
    )


def laluan_cache(uid):
    k, no = uid.rsplit('#', 1)
    src, stem = k.split(':', 1)
    return f'{CFG["cache"]}/{src}/{stem}/{no}.json'


def gabung_kos(jumlah, meta):
    for kunci in ('panggilan', 'input', 'output', 'reasoning', 'cache_read'):
        jumlah[kunci] = jumlah.get(kunci, 0) + int(meta.get(kunci) or 0)
    jumlah['cost'] = round(jumlah.get('cost', 0.0) + float(meta.get('cost') or 0.0), 8)


def proses_unit(row, teks, data_petunjuk, templat, senarai_bab, kod_sah, ulang_gagal,
                sumber='blok'):
    uid = row['unit_id']
    fail_cache = laluan_cache(uid)
    if os.path.exists(fail_cache):
        try:
            lama = json.load(open(fail_cache, encoding='utf-8'))
            if lama.get('status') != 'gagal' or not ulang_gagal:
                return lama, True
        except Exception:
            pass

    no_unit = int(uid.rsplit('#', 1)[-1])
    mcetak = markah_sasaran(row)
    teks_bersih = potong_teks_had(teks)
    calon = skor_calon_3(teks, data_petunjuk)

    # Unit dari halaman arahan/kulit atau baris arahan: bukan soalan sebenar.
    if sumber == 'arahan' or any(m in teks[:300].lower() for m in PENANDA_SOALAN_PALSU):
        rekod = {
            'unit_id': uid, 'kod_markah': [], 'kod_utama': '', 'kongsi': 0.0,
            'model': '', 'cubaan': 0, 'pembaikan': False, 'status': 'buang',
            'kos_teks': {'panggilan': 0, 'input': 0, 'output': 0, 'reasoning': 0,
                         'cache_read': 0, 'cost': 0.0},
            'calon_leksikon': calon, 'ralat': 'halaman-arahan',
        }
        os.makedirs(os.path.dirname(fail_cache), exist_ok=True)
        with open(fail_cache, 'w', encoding='utf-8') as f:
            json.dump(rekod, f, ensure_ascii=False, indent=1)
        return rekod, False

    # Teks halaman (blok soalan gagal dipotong): jumlah markah tidak boleh dipercayai,
    # jadi gerbang markah dilonggarkan dan tag ditanda `semakan:teks-halaman`.
    longgar = sumber == 'halaman'
    gerbang = 0 if longgar else mcetak

    # Unit buta (teks OCR kosong/pendek): jangan tanya model teks — ia akan mereka
    # kod daripada tiada. Tanda `buta`, tunggu laluan VLM (imej `bank/`).
    min_aksara = 25 if row.get('jenis') == 'objektif' else CFG['min_aksara_model']
    if len(teks.strip()) < min_aksara:
        rekod = {
            'unit_id': uid, 'kod_markah': [], 'kod_utama': '', 'kongsi': 0.0,
            'model': '', 'cubaan': 0, 'pembaikan': False, 'status': 'buta',
            'kos_teks': {'panggilan': 0, 'input': 0, 'output': 0, 'reasoning': 0,
                         'cache_read': 0, 'cost': 0.0},
            'calon_leksikon': calon, 'ralat': f'teks {len(teks.strip())} aksara',
        }
        os.makedirs(os.path.dirname(fail_cache), exist_ok=True)
        with open(fail_cache, 'w', encoding='utf-8') as f:
            json.dump(rekod, f, ensure_ascii=False, indent=1)
        return rekod, False

    soalan_blok = (f'[{no_unit}] (markah tercetak: '
                   f'{"tiada" if gerbang == 0 else gerbang})\n{teks_bersih}')
    p_teks = templat.format(
        nama_kertas=row['kertas'],
        senarai_bab=senarai_bab,
        senarai_petunjuk=format_petunjuk_pendek(calon),
        soalan=soalan_blok,
    )

    kos_jumlah = {'panggilan': 0, 'input': 0, 'output': 0, 'reasoning': 0, 'cache_read': 0, 'cost': 0.0}
    ralat_akhir = ''
    output_akhir = ''
    model_pakai = CFG['model']
    pembaikan_guna = False
    cubaan_dibuat = 0

    for cubaan in range(1, CFG['cubaan'] + 1):
        cubaan_dibuat = cubaan
        if cubaan == 1:
            m = CFG['model']
            isi_prompt = p_teks
        elif cubaan == 2 and output_akhir:
            # Gagal (a)-(c): satu pusingan pembaikan menggunakan model utama.
            m = CFG['model']
            pembaikan_guna = True
            isi_prompt = prompt_pembaikan(no_unit, gerbang, output_akhir, ralat_akhir, teks_bersih, kod_sah)
        else:
            # Cubaan terakhir jatuh ke sandaran apabila tersedia.
            m = CFG['sandaran'] if CFG['sandaran'] else CFG['model']
            pembaikan_guna = False
            isi_prompt = p_teks

        model_pakai = f'api/{CFG["api_model"]}' if CFG['api'] == '1' else m
        out, meta, err_cli = panggil(m, isi_prompt)
        gabung_kos(kos_jumlah, meta)
        if err_cli:
            ralat_akhir = err_cli
            output_akhir = ''
            continue

        output_akhir = out
        data_json = urai_json(out)
        sah, err_gate = sahkan_v3(data_json, no_unit, gerbang, kod_sah)
        if sah and longgar and sah['status'] == 'ok':
            sah['status'] = 'semakan:teks-halaman'
        if sah:
            rekod = {
                'unit_id': uid,
                'kod_markah': sah['kod_markah'],
                'kod_utama': sah['kod_utama'],
                'kongsi': sah['kongsi'],
                'model': model_pakai,
                'cubaan': cubaan_dibuat,
                'pembaikan': pembaikan_guna,
                'status': sah['status'],
                'kos_teks': kos_jumlah,
                'calon_leksikon': calon,
                'ralat': '',
            }
            os.makedirs(os.path.dirname(fail_cache), exist_ok=True)
            with open(fail_cache, 'w', encoding='utf-8') as f:
                json.dump(rekod, f, ensure_ascii=False, indent=1)
            return rekod, False
        ralat_akhir = err_gate

    rekod = {
        'unit_id': uid,
        'kod_markah': [],
        'kod_utama': '',
        'kongsi': 0.0,
        'model': model_pakai,
        'cubaan': cubaan_dibuat,
        'pembaikan': pembaikan_guna,
        'status': 'gagal',
        'kos_teks': kos_jumlah,
        'calon_leksikon': calon,
        'ralat': ralat_akhir or 'gagal',
    }
    os.makedirs(os.path.dirname(fail_cache), exist_ok=True)
    with open(fail_cache, 'w', encoding='utf-8') as f:
        json.dump(rekod, f, ensure_ascii=False, indent=1)
    return rekod, False


def tulis_v3_csv(cache_dir, keluar_csv):
    rekod = []
    if os.path.isdir(cache_dir):
        for akar, _, fail in os.walk(cache_dir):
            for fn in fail:
                if not fn.endswith('.json'):
                    continue
                try:
                    d = json.load(open(os.path.join(akar, fn), encoding='utf-8'))
                    rekod.append(d)
                except Exception:
                    continue
    rekod.sort(key=lambda d: d.get('unit_id', ''))
    os.makedirs(os.path.dirname(keluar_csv), exist_ok=True)
    with open(keluar_csv, 'w', newline='', encoding='utf-8') as f:
        w = csv.writer(f)
        w.writerow(CSV_LAJUR)
        for d in rekod:
            w.writerow([
                d.get('unit_id', ''),
                json.dumps(d.get('kod_markah') or [], ensure_ascii=False, separators=(',', ':')),
                d.get('kod_utama', ''),
                d.get('kongsi', 0.0),
                d.get('model', ''),
                d.get('cubaan', 0),
                d.get('status', 'gagal'),
            ])
    return len(rekod)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--had', type=int, default=CFG['had'], help='had unit diproses (0 = semua)')
    ap.add_argument('--kertas', default='', help='tapis nama kertas (sempadan kata)')
    ap.add_argument('--model', default=CFG['model'])
    ap.add_argument('--sandaran', default=CFG['sandaran'])
    ap.add_argument('--serentak', type=int, default=CFG['serentak'])
    ap.add_argument('--mod', choices=['semua', 'pilot'], default='semua')
    ap.add_argument('--benih', type=int, default=CFG['benih'])
    ap.add_argument('--ulang-gagal', action='store_true')
    args = ap.parse_args()

    CFG['had'] = args.had
    CFG['model'] = args.model
    CFG['sandaran'] = args.sandaran
    CFG['serentak'] = max(1, args.serentak)
    CFG['benih'] = args.benih

    data_petunjuk = muat_petunjuk(CFG['petunjuk'])
    kod_sah = set(data_petunjuk.keys())
    senarai_bab = senarai_bab_teks(data_petunjuk)
    templat = open(CFG['prompt'], encoding='utf-8').read()
    rows = muat_bab_csv(CFG['bab_csv'])

    if args.kertas:
        pola = re.compile(r'(?<![0-9A-Za-z])' + re.escape(args.kertas))
        rows = [r for r in rows if pola.search(os.path.basename(r['kertas']))]

    teks_peta, sumber_peta = bina_indeks_teks(rows)
    if args.mod == 'pilot':
        rows = pilih_pilot(rows, teks_peta, data_petunjuk, CFG['benih'])
    if CFG['had'] > 0:
        rows = rows[:CFG['had']]

    agih.log(f'tag_v3: {len(rows)} unit (mod={args.mod}, model={CFG["model"]}, '
             f'sandaran={CFG["sandaran"]}, serentak={CFG["serentak"]})')

    giliran = Queue()
    for r in rows:
        giliran.put(r)

    kunci = threading.Lock()
    kira = {'ok': 0, 'seri': 0, 'gagal': 0, 'buta': 0, 'pembaikan': 0, 'cache': 0, 'siap': 0}

    def pekerja():
        while True:
            try:
                r = giliran.get_nowait()
            except Exception:
                return
            try:
                rek, dari_cache = proses_unit(
                    r, teks_peta.get(r['unit_id'], ''), data_petunjuk,
                    templat, senarai_bab, kod_sah, args.ulang_gagal,
                    sumber_peta.get(r['unit_id'], '')
                )
                with kunci:
                    kira['siap'] += 1
                    st = rek.get('status', 'gagal')
                    kira[st] = kira.get(st, 0) + 1
                    if rek.get('pembaikan') and st != 'gagal':
                        kira['pembaikan'] += 1
                    if dari_cache:
                        kira['cache'] += 1
                    if kira['siap'] % 20 == 0 or kira['siap'] == len(rows):
                        agih.log(
                            f'  [{kira["siap"]}/{len(rows)}] ok={kira["ok"]} '
                            f'seri={kira["seri"]} gagal={kira["gagal"]} '
                            f'baik={kira["pembaikan"]} cache={kira["cache"]}'
                        )
            finally:
                giliran.task_done()

    benang = [threading.Thread(target=pekerja, daemon=True) for _ in range(CFG['serentak'])]
    for b in benang:
        b.start()
    for b in benang:
        b.join()

    jum_csv = tulis_v3_csv(CFG['cache'], CFG['keluar'])
    agih.log(f'selesai: {kira} | {jum_csv} baris -> {CFG["keluar"]}')


if __name__ == '__main__':
    main()
