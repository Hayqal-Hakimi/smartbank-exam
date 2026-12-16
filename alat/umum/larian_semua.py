#!/usr/bin/env python3
"""Larian penuh fasa tempatan + peringkat model (satu orkestrator).

    python3 alat/umum/larian_semua.py                     # tempatan: L1 -> L2 -> L2-check -> cantum
    python3 alat/umum/larian_semua.py --pekerja 3 --batch-l1 16 --batch-l2 12
    python3 alat/umum/larian_semua.py --peringkat ocr     # PP-OCRv5 satu proses (E1)
    python3 alat/umum/larian_semua.py --peringkat l3      # 4 pekerja, unit tidak bertindih
    python3 alat/umum/larian_semua.py --peringkat l4a
    python3 alat/umum/larian_semua.py --peringkat l4
    python3 alat/umum/larian_semua.py --peringkat l3 --unit U1 --unit U2 ... --pekerja 4

`--peringkat semua` (lalai) hanya menjalankan lapisan tempatan L1..cantum; ia
TIDAK memanggil model. Peringkat model (l3/l4a) hanya untuk unit calon laluan
HTML: unit produk yang ada halaman gagal L2-check dan tidak ditebus PP-OCRv5
lulus. Pekerja 0 guna model free -> bayar; pekerja 1..N-1 kedua-dua env model
ditunjuk ke model bayar (1 laluan). Setiap pekerja menerima senarai `unit_id`
yang tidak bertindih (agihan_unit).

Resume: setiap peringkat baca log sedia ada dan hanya proses yang belum siap.
Hentikan bila suhu CPU >= LARIAN_SUHU_MAKS (rehat ulang sehingga <= LARIAN_SUHU_SASAR).
"""
import argparse
import csv
import json
import os
import re
import subprocess
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import metrik

AKAR = metrik.AKAR


def _laluan(v):
    return v if os.path.isabs(v) else os.path.join(AKAR, v)


CFG = {
    'imej_dir': os.environ.get('IMEJ_DIR', 'bank/imej'),
    'unit_csv': os.environ.get('IMEJP_UNIT_CSV', 'bank/unit.csv'),
    'bersih_dir': os.environ.get('L2_KELUAR', 'kerja/umum/bersih'),
    'l1_log': os.environ.get('L1_KELUAR', 'kerja/umum/l1.csv'),
    'l2_log': os.environ.get('L2_LOG', 'kerja/umum/l2.csv'),
    'l2c_log': os.environ.get('L2C_KELUAR', 'kerja/umum/l2-check.csv'),
    'panjang_log': os.environ.get('IMEJP_LOG', 'kerja/umum/imej-panjang.csv'),
    'status': os.environ.get('LARIAN_STATUS', 'kerja/umum/larian-status.json'),
    'gagal_log': os.environ.get('LARIAN_GAGAL', 'kerja/umum/larian-gagal.csv'),
    'pekerja': int(os.environ.get('LARIAN_PEKERJA', '4')),
    'batch_l1': int(os.environ.get('LARIAN_BATCH_L1', '16')),
    'batch_l2': int(os.environ.get('LARIAN_BATCH_L2', '12')),
    'batch_l2c': int(os.environ.get('LARIAN_BATCH_L2C', '6')),
    'batch_panjang': int(os.environ.get('LARIAN_BATCH_PANJANG', '20')),
    'suhu_maks': float(os.environ.get('LARIAN_SUHU_MAKS', '80.0')),
    'suhu_sasaran': float(os.environ.get('LARIAN_SUHU_SASAR', '72.0')),
    'rehat': float(os.environ.get('LARIAN_REHAT', '15')),
    'unit_guna': os.environ.get('LARIAN_UNIT_GUNA', 'bank/unit-guna.csv'),
    'ocr_v5_log': os.environ.get('LARIAN_OCR_V5_LOG', 'kerja/umum/ocr-v5.csv'),
    'l3_log': os.environ.get('LARIAN_L3_LOG', 'kerja/umum/l3.csv'),
    'l4a_log': os.environ.get('LARIAN_L4A_LOG', 'kerja/umum/l4a.csv'),
    'log_pekerja': os.environ.get('LARIAN_LOG_PEKERJA', 'kerja/umum/log-pekerja'),
    'ocr_python': os.environ.get('LARIAN_OCR_PYTHON', '.venv-ocr/bin/python'),
    'model_free': os.environ.get('LARIAN_MODEL_FREE',
                                'opencode/deepseek-v4.1-flash-free'),
    'model_bayar': os.environ.get('LARIAN_MODEL_BAYAR',
                                  'opencode-go/deepseek-v4.1-flash'),
    'cadangan_ppocr': os.environ.get('LARIAN_CADANGAN_PPOCR', 'ppocr_v5_atau_render'),
}
KUNCI_KIRA = threading.Lock()


def suhu():
    try:
        r = subprocess.run(['sensors'], capture_output=True, text=True, timeout=5)
        for baris in r.stdout.splitlines():
            if 'Package id 0:' in baris:
                m = re.search(r'([+-]?\d+(?:\.\d+)?)°C', baris)
                if m:
                    return float(m.group(1))
    except Exception:
        pass
    try:
        akar = '/sys/class/hwmon'
        for h in sorted(os.listdir(akar)):
            f = os.path.join(akar, h, 'temp1_input')
            if os.path.exists(f):
                return int(open(f).read().strip()) / 1000.0
    except Exception:
        pass
    return None


def tunggu_suhu(logf):
    while True:
        t = suhu()
        if t is None or t < CFG['suhu_maks']:
            return t
        logf(f'suhu {t:.0f}°C >= {CFG["suhu_maks"]:.0f}°C — rehat {CFG["rehat"]:.0f}s')
        time.sleep(CFG['rehat'])


def baca_kunci(laluan, syarat=None):
    fp = _laluan(laluan)
    if not os.path.exists(fp):
        return set()
    hasil = set()
    with open(fp, newline='', encoding='utf-8') as f:
        for r in csv.DictReader(f):
            k = r.get('fail') or r.get('unit_id')
            if not k:
                continue
            if syarat and not syarat(r):
                continue
            hasil.add(k)
    return hasil


def halaman_semua():
    akar = _laluan(CFG['imej_dir'])
    hasil = []
    for a, _, fs in os.walk(akar):
        for f in sorted(fs):
            if f.lower().endswith(('.jpg', '.jpeg', '.png')):
                hasil.append(os.path.relpath(os.path.join(a, f), akar))
    hasil.sort()
    return hasil


def baca_rows(laluan):
    fp = _laluan(laluan)
    if not os.path.exists(fp):
        return []
    with open(fp, newline='', encoding='utf-8') as f:
        return list(csv.DictReader(f))


def halaman_unit(medan):
    return [x[len('imej/'):] if x.startswith('imej/') else x
            for x in (medan or '').split(';') if x.strip()]


def calon_model():
    """Unit produk yang ada halaman gagal L2-check dan belum ditebus PP-OCRv5.

    Pemutus per unit (bukan per halaman): semua halaman lulus L2-check, atau
    halaman B-gagal sudah ada baris PP-OCRv5 lulus=1 -> bukan calon L3.
    """
    l2 = {r.get('fail', ''): r for r in baca_rows(CFG['l2c_log'])}
    v5 = {r.get('fail') for r in baca_rows(CFG['ocr_v5_log'])
          if str(r.get('lulus', '')).strip() == '1' and r.get('fail')}
    calon = []
    for r in baca_rows(CFG['unit_guna']):
        uid = r.get('unit_id')
        if not uid:
            continue
        hals = halaman_unit(r.get('imej', ''))
        perlu = not hals
        for rel in hals:
            b = l2.get(rel)
            if b and str(b.get('lulus', '')).strip() == '1':
                continue
            if (b and str(b.get('cadangan', '')).strip() == CFG['cadangan_ppocr']
                    and rel in v5):
                continue
            perlu = True
            break
        if perlu:
            calon.append(uid)
    return calon


def agihan_unit(senarai, pekerja=None):
    """Bahagi unit_id kepada `pekerja` ketul tidak bertindih (round-robin).

    Pulangkan senarai (indeks_pekerja, senarai_unit). Semakan integriti:
    gabungan mesti sama dengan input dan tiada unit berulang.
    """
    pekerja = max(1, int(CFG['pekerja'] if pekerja is None else pekerja))
    ketul = [list(senarai[i::pekerja]) for i in range(pekerja)]
    semua = [u for k in ketul for u in k]
    if len(semua) != len(senarai) or len(set(semua)) != len(set(senarai)):
        raise RuntimeError('agihan_unit: unit hilang/bertindih')
    return list(enumerate(ketul))


def l3_siap_row(r):
    return (bool(str((r or {}).get('fail_html', '')).strip())
            and not str((r or {}).get('nota', '')).startswith('gagal'))


def l4a_siap_row(r):
    return (str((r or {}).get('l4a_lulus', '')) == '1'
            and (r or {}).get('tindakan') == 'LULUS')


def jalan_stream(nama_log, arahan, env, logf, awalan):
    """Jalankan satu proses; salin stdout ke log pekerja + logf berawalan."""
    fp_log = os.path.join(_laluan(CFG['log_pekerja']), nama_log)
    os.makedirs(os.path.dirname(fp_log), exist_ok=True)
    with open(fp_log, 'w', encoding='utf-8') as fl:
        fl.write('# ' + ' '.join(arahan[:3]) + f' ... ({len(arahan)} arg)\n')
        fl.flush()
        p = subprocess.Popen(arahan, cwd=AKAR, env=env, stdout=subprocess.PIPE,
                             stderr=subprocess.STDOUT, text=True, bufsize=1)
        for baris in p.stdout:
            fl.write(baris)
            fl.flush()
            logf(f'[{awalan}] {baris.rstrip()}')
        return p.wait()


def peringkat_unit(nama, pending, skrip, logf):
    """Peringkat model: satu proses per pekerja dengan unit_id tidak bertindih."""
    if not pending:
        logf(f'[{nama}] tiada yang perlu diproses')
        return
    ketul = agihan_unit(pending, CFG['pekerja'])
    aktif = [(i, u) for i, u in ketul if u]
    logf(f'[{nama}] total={len(pending)} pekerja={len(aktif)}/{CFG["pekerja"]} '
         f'agihan={[(i, len(u)) for i, u in aktif]}')
    kira = {'mula': time.time()}

    def kerja(item):
        idx, unit = item
        t = tunggu_suhu(logf)
        env = os.environ.copy()
        env['UMUM_WORKER'] = f'{nama}-w{idx}'
        env['UMUM_MODEL_BAYAR'] = CFG['model_bayar']
        env['UMUM_MODEL_FREE'] = (CFG['model_free'] if idx == 0
                                  else CFG['model_bayar'])
        arahan = [sys.executable, skrip]
        for u in unit:
            arahan += ['--unit', u]
        logf(f'[{nama}] w{idx}: {len(unit)} unit | model '
             f'{env["UMUM_MODEL_FREE"]} -> {env["UMUM_MODEL_BAYAR"]}')
        mula = time.time()
        rc = jalan_stream(f'{nama}-w{idx}.log', arahan, env, logf, f'{nama}:w{idx}')
        logf(f'[{nama}] w{idx} selesai rc={rc} {time.time() - mula:.1f}s '
             f'suhu={t if t is None else round(t)}°C')

    with ThreadPoolExecutor(max_workers=len(aktif)) as ex:
        list(ex.map(kerja, aktif))
    logf(f'[{nama}] selesai {time.time() - kira["mula"]:.1f}s')


def peringkat_tunggal(nama, arahan, logf, env_tambahan=None):
    env = os.environ.copy()
    env['UMUM_WORKER'] = nama
    env.update(env_tambahan or {})
    logf(f'[{nama}] jalan: {arahan[0]} {arahan[1:4]}'
         f'{" ..." if len(arahan) > 4 else ""}')
    mula = time.time()
    rc = jalan_stream(f'{nama}.log', arahan, env, logf, nama)
    logf(f'[{nama}] selesai rc={rc} {time.time() - mula:.1f}s')
    return rc


def tulis_status(data):
    fp = _laluan(CFG['status'])
    os.makedirs(os.path.dirname(fp), exist_ok=True)
    tmp = fp + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
    os.replace(tmp, fp)


def catat_gagal(senarai):
    if not senarai:
        return
    fp = _laluan(CFG['gagal_log'])
    os.makedirs(os.path.dirname(fp), exist_ok=True)
    k = metrik.kunci_fail(fp)
    try:
        baru = not os.path.exists(fp)
        with open(fp, 'a', newline='', encoding='utf-8') as f:
            w = csv.writer(f)
            if baru:
                w.writerow(['masa', 'peringkat', 'kunci', 'nota'])
            for row in senarai:
                w.writerow(row)
    finally:
        k.close()


def jalankan_batch(fail, arg_flag, logf, peringkat, subprocess_label=''):
    """Jalankan satu batch; jika gagal, cuba satu-satu. Pulangkan (ok, gagal)."""
    if not fail:
        return 0, []
    skrip = {
        'l1': 'alat/umum/l1_semak.py',
        'l2': 'alat/umum/l2_bersih.py',
        'l2c': 'alat/umum/l2_semak.py',
        'panjang': 'alat/umum/imej_panjang.py',
    }[peringkat]

    def arahan(senarai):
        a = [sys.executable, skrip]
        for x in senarai:
            a += [arg_flag, x]
        return a

    r = subprocess.run(arahan(fail), cwd=AKAR, capture_output=True, text=True)
    if r.returncode == 0:
        return len(fail), []
    gagal = []
    for x in fail:
        rs = subprocess.run(arahan([x]), cwd=AKAR, capture_output=True, text=True)
        if rs.returncode != 0:
            gagal.append([time.strftime('%Y-%m-%d %H:%M:%S'), peringkat, x,
                          (rs.stderr or '').strip()[-160:]])
    return len(fail) - len(gagal), gagal


def peringkat_jalan(nama, pending, batch_size, arg_flag, logf, label):
    total = len(pending)
    if not total:
        logf(f'[{nama}] tiada yang perlu diproses')
        return 0, 0
    batches = [pending[i:i + batch_size] for i in range(0, total, batch_size)]
    kira = {'selesai': 0, 'gagal': 0, 'mula': time.time()}
    cetak = threading.Lock()

    def lapor(threading_lock=True):
        with KUNCI_KIRA:
            t = suhu()
            lalu = time.time() - kira['mula']
            data = {
                'peringkat': nama, 'total': total,
                'halaman_diproses': kira['selesai'],
                'gagal': kira['gagal'],
                'peratus': round(100.0 * kira['selesai'] / max(1, total), 1),
                'lalu_s': round(lalu, 1),
                'suhu_c': t, 'masa': time.strftime('%Y-%m-%d %H:%M:%S'),
            }
            try:
                tulis_status(data)
            except Exception:
                pass

    def kerja_batch(batch):
        t = tunggu_suhu(logf)
        ok, gagal = jalankan_batch(batch, arg_flag, logf, nama)
        with KUNCI_KIRA:
            kira['selesai'] += ok
            kira['gagal'] += len(gagal)
            if gagal:
                catat_gagal(gagal)
        with cetak:
            pm = kira['selesai']
            logf(f'[{nama}] {pm}/{total} ({100.0 * pm / max(1, total):.1f}%) '
                 f'gagal={kira["gagal"]} suhu={t if t is None else round(t)}°C')
        lapor()

    lapor()
    with ThreadPoolExecutor(max_workers=CFG['pekerja']) as ex:
        list(ex.map(kerja_batch, batches))
    lapor()
    return kira['selesai'], kira['gagal']


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--pekerja', type=int, default=None)
    ap.add_argument('--peringkat', default='semua',
                    choices=['semua', 'l1', 'l2', 'l2c', 'panjang',
                             'ocr', 'l3', 'l4a', 'l4'])
    ap.add_argument('--unit', action='append', default=[],
                    help='hadkan peringkat l3/l4a/l4 kepada unit_id tersenarai')
    args = ap.parse_args()
    if args.pekerja:
        CFG['pekerja'] = args.pekerja
    if args.unit and args.peringkat in ('semua', 'l1', 'l2', 'l2c', 'panjang', 'ocr'):
        raise SystemExit('--unit hanya untuk --peringkat l3, l4a atau l4')
    os.makedirs('/tmp/opencode', exist_ok=True)
    lk = threading.Lock()

    def logf(s):
        with lk:
            print(f'{time.strftime("%H:%M:%S")} {s}', flush=True)

    logf(f'LARIAN CFG: {CFG}')
    halaman = halaman_semua()
    logf(f'halaman bank/imej: {len(halaman)}')
    ringkas = {}

    if args.peringkat in ('semua', 'l1'):
        siap = baca_kunci(CFG['l1_log'])
        pending = [p for p in halaman if p not in siap]
        logf(f'[L1] siap={len(halaman) - len(pending)} pending={len(pending)}')
        ok, gagal = peringkat_jalan('l1', pending, CFG['batch_l1'], '--fail',
                                    logf, 'L1')
        ringkas['L1'] = {'ok': ok, 'gagal': gagal}

    if args.peringkat in ('semua', 'l2'):
        def ok_l2(r):
            if r.get('ok') != '1':
                return False
            return os.path.exists(os.path.join(_laluan(CFG['bersih_dir']), r['fail']))
        siap = baca_kunci(CFG['l2_log'], ok_l2)
        pending = [p for p in halaman if p not in siap]
        logf(f'[L2] siap={len(halaman) - len(pending)} pending={len(pending)}')
        ok, gagal = peringkat_jalan('l2', pending, CFG['batch_l2'], '--fail',
                                    logf, 'L2')
        ringkas['L2'] = {'ok': ok, 'gagal': gagal}

    if args.peringkat in ('semua', 'l2c'):
        siap = baca_kunci(CFG['l2c_log'])
        pending = [p for p in halaman if p not in siap]
        logf(f'[L2-check] siap={len(halaman) - len(pending)} pending={len(pending)}')
        ok, gagal = peringkat_jalan('l2c', pending, CFG['batch_l2c'], '--fail',
                                    logf, 'L2C')
        ringkas['L2-check'] = {'ok': ok, 'gagal': gagal}

    if args.peringkat in ('semua', 'panjang'):
        with open(_laluan(CFG['unit_csv']), newline='', encoding='utf-8') as f:
            unit = [r['unit_id'] for r in csv.DictReader(f)]
        siap = baca_kunci(CFG['panjang_log'],
                          lambda r: r.get('ok') == '1' and bool(r.get('keluar')))
        pending = [u for u in unit if u not in siap]
        logf(f'[cantum] siap={len(unit) - len(pending)} pending={len(pending)}')
        ok, gagal = peringkat_jalan('panjang', pending, CFG['batch_panjang'],
                                    '--unit', logf, 'CAN TUM')
        ringkas['cantum'] = {'ok': ok, 'gagal': gagal}

    if args.peringkat == 'ocr':
        py = CFG['ocr_python']
        if not os.path.isabs(py):
            py = os.path.join(AKAR, py)
        if not os.path.exists(py):
            raise SystemExit('OCR python tiada: ' + py)
        # OCR tempatan: satu proses Paddle (jangan selarikan 4 proses pada 7.7 GiB)
        peringkat_tunggal('ocr', [py, 'alat/umum/ocr_kedua.py', '--semua'], logf)

    if args.peringkat in ('l3', 'l4a'):
        calon = calon_model()
        l3_log = {r['unit_id']: r for r in baca_rows(CFG['l3_log']) if r.get('unit_id')}
        if args.peringkat == 'l3':
            pending = [u for u in calon if not l3_siap_row(l3_log.get(u, {}))]
            skrip = 'alat/umum/l3_bina.py'
        else:
            l4a_log = {r['unit_id']: r for r in baca_rows(CFG['l4a_log'])
                       if r.get('unit_id')}
            pending = [u for u in calon
                       if l3_siap_row(l3_log.get(u, {}))
                       and not l4a_siap_row(l4a_log.get(u, {}))]
            skrip = 'alat/umum/l4a_semak.py'
        if args.unit:
            minta = set(args.unit)
            set_calon = set(calon)
            luar = [u for u in args.unit if u not in set_calon]
            if luar:
                logf(f'[{args.peringkat}] bukan calon laluan model (dilangkau): {luar}')
            pending = [u for u in pending if u in minta]
        logf(f'[{args.peringkat.upper()}] calon={len(calon)} pending={len(pending)} '
             f'pekerja={CFG["pekerja"]}')
        peringkat_unit(args.peringkat, pending, skrip, logf)
        ringkas[args.peringkat.upper()] = {'pending': len(pending)}

    if args.peringkat == 'l4':
        arg = []
        for u in args.unit:
            arg += ['--unit', u]
        if not args.unit:
            arg = ['--semua']
        peringkat_tunggal('l4', [sys.executable, 'alat/umum/l4_semak.py'] + arg, logf)

    logf(f'SELESAI RINGKAS: {ringkas}')
    try:
        with open(_laluan(CFG['status']), 'w', encoding='utf-8') as f:
            json.dump({'selesai': True, 'ringkas': ringkas,
                       'masa': time.strftime('%Y-%m-%d %H:%M:%S')}, f,
                      ensure_ascii=False, indent=2)
    except Exception:
        pass


if __name__ == '__main__':
    main()
