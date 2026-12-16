#!/usr/bin/env python3
"""Pembantu panggilan model umum — percuma dahulu, sandaran berbayar, cache JSON.

Semua nilai dalam CFG (env override). Tiada LLM dipanggil jika cache sama ada.
Cache dikunci per hash, disemak semula selepas kunci, dan ditulis atomik.
`UMUM_MODEL_BACA_CACHE=0` mematikan baca cache untuk proses retry sahaja.
Setiap panggilan/cache-hit dilog ke `model-panggilan.csv` (worker, konteks,
model, masa, cubaan, sebab fallback) untuk audit kos/serentakan.

    from model import tanya
    data = tanya(prompt, imej='bank/imej/.../p07.jpg', jenis='list')
"""
import csv
import hashlib
import json
import os
import re
import subprocess
import time


AKAR = os.environ.get('SMARTBANK_AKAR',
                      os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
_CACHE = os.environ.get('UMUM_MODEL_CACHE', os.path.join(AKAR, 'kerja/umum/model-cache'))
CFG = {
    'model_free': os.environ.get('UMUM_MODEL_FREE', 'opencode/deepseek-v4.1-flash-free'),
    'model_bayar': os.environ.get('UMUM_MODEL_BAYAR', 'opencode-go/deepseek-v4.1-flash'),
    'timeout': int(os.environ.get('UMUM_MODEL_TIMEOUT', '600')),
    'cuba': int(os.environ.get('UMUM_MODEL_CUBA', '2')),
    'cache': _CACHE,
    'versi': os.environ.get('UMUM_MODEL_VERSI', 'v1'),
    'baca_cache': os.environ.get('UMUM_MODEL_BACA_CACHE', '1') != '0',
    'worker': os.environ.get('UMUM_WORKER', ''),
    'fallback_log': os.environ.get('UMUM_MODEL_FALLBACK_LOG',
                                    os.path.join(AKAR, 'kerja/umum/model-fallback.csv')),
    'panggilan_log': os.environ.get('UMUM_MODEL_LOG',
                                     os.path.join(AKAR, 'kerja/umum/model-panggilan.csv')),
    'mati_dir': os.environ.get('UMUM_MODEL_MATI_DIR',
                                os.path.join(os.path.dirname(_CACHE), 'model-mati')),
    'mati_ttl': float(os.environ.get('UMUM_MODEL_MATI_TTL', '1800')),
}
LAJUR_FALLBACK = ['masa', 'worker', 'model_free', 'model_bayar', 'sebab', 'konteks']
LAJUR_PANGGILAN = ['masa', 'worker', 'konteks', 'model', 'cache', 'masa_s',
                   'cubaan', 'fallback', 'cache_key']
_FREE_MATI = False
_FREE_MATI_SEBAB = ''
_FALLBACK_DILOG = set()
POLA_KUOTA = re.compile(
    r'quota|rate.?limit|too many requests|\b429\b|usage limit|limit exceeded|'
    r'had penggunaan|kapasiti penuh|overloaded|'
    r'has OpenCode Go|switch to an OpenCode Go model', re.I)


def _tulis_json_atomik(laluan, data):
    import tempfile
    os.makedirs(os.path.dirname(laluan), exist_ok=True)
    fd, tmp = tempfile.mkstemp(prefix=os.path.basename(laluan) + '.', suffix='.tmp',
                               dir=os.path.dirname(laluan))
    try:
        with os.fdopen(fd, 'w', encoding='utf-8') as f:
            json.dump(data, f, ensure_ascii=False, indent=1)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp, laluan)
    except Exception:
        try:
            os.remove(tmp)
        except OSError:
            pass
        raise


def _kunci(laluan):
    import fcntl
    os.makedirs(os.path.dirname(laluan), exist_ok=True)
    f = open(laluan + '.lock', 'a')
    fcntl.flock(f, fcntl.LOCK_EX)
    return f


def _tambah_csv(fp, lajur, row):
    k = _kunci(fp)
    try:
        baru = not os.path.exists(fp) or os.path.getsize(fp) == 0
        with open(fp, 'a', newline='', encoding='utf-8') as f:
            w = csv.DictWriter(f, fieldnames=lajur)
            if baru:
                w.writeheader()
            w.writerow({k2: row.get(k2, '') for k2 in lajur})
            f.flush()
            os.fsync(f.fileno())
    finally:
        k.close()


def _log_fallback(model_free, model_bayar, sebab, konteks=''):
    _tambah_csv(CFG['fallback_log'], LAJUR_FALLBACK, {
        'masa': time.strftime('%Y-%m-%d %H:%M:%S'),
        'worker': CFG['worker'],
        'model_free': model_free,
        'model_bayar': model_bayar,
        'sebab': (sebab or '')[:300],
        'konteks': konteks or '',
    })


def _log_panggilan(konteks, model, cache, masa_s, cubaan, fallback, cache_key):
    _tambah_csv(CFG['panggilan_log'], LAJUR_PANGGILAN, {
        'masa': time.strftime('%Y-%m-%d %H:%M:%S'),
        'worker': CFG['worker'],
        'konteks': konteks or '',
        'model': model or '',
        'cache': 1 if cache else 0,
        'masa_s': masa_s,
        'cubaan': cubaan,
        'fallback': (fallback or '')[:300],
        'cache_key': cache_key or '',
    })


def _fail_mati(model_free):
    h = hashlib.sha1(model_free.encode()).hexdigest()
    return os.path.join(CFG['mati_dir'], h + '.json')


def _baca_mati(model_free):
    """Sebab free model dianggap mati (kuota) dalam TTL, atau ''."""
    try:
        with open(_fail_mati(model_free), encoding='utf-8') as f:
            d = json.load(f)
        if time.time() - float(d.get('masa_epoch', 0)) < CFG['mati_ttl']:
            return d.get('sebab') or 'mati'
    except Exception:
        pass
    return ''


def _tulis_mati(model_free, sebab):
    """Tanda free mati dikongsi antara proses pekerja; pulangkan True jika baharu."""
    lama = bool(_baca_mati(model_free))
    _tulis_json_atomik(_fail_mati(model_free), {
        'model': model_free, 'sebab': sebab, 'masa_epoch': time.time()})
    return not lama


def _hash(prompt, imej, jenis):
    h = hashlib.sha256()
    h.update(CFG['versi'].encode())
    h.update(b'\0' + jenis.encode() + b'\0' + prompt.encode())
    for p in imej or []:
        h.update(b'\0' + os.path.abspath(p).encode() + b'\0')
        with open(p, 'rb') as f:
            for b in iter(lambda: f.read(1 << 20), b''):
                h.update(b)
    return h.hexdigest()


def kunci_cache(prompt, imej=None, jenis='object'):
    """Kunci cache daripada input semantik yang stabil (fail asal, bukan render sementara)."""
    if isinstance(imej, str):
        imej = [imej]
    return _hash(prompt, [p for p in (imej or []) if p], jenis)


def _json_dari(teks, jenis):
    """Ambil JSON sah pertama (objek atau tatasusunan) dari output model."""
    if not teks:
        return None
    pasangan = {'object': ('{', '}'), 'list': ('[', ']')}
    buka, tutup = pasangan.get(jenis, ('{', '}'))
    for m in re.finditer(re.escape(buka), teks):
        for tamat in range(len(teks), m.start(), -1):
            if teks[tamat - 1] != tutup:
                continue
            try:
                data = json.loads(teks[m.start():tamat])
            except Exception:
                continue
            if isinstance(data, (dict if jenis != 'list' else list)):
                return data
    return None


def _panggil_satu(model, prompt, imej):
    cmd = ['opencode', 'run', '-m', model, '--archived']
    for p in imej or []:
        cmd += ['-f', p]
    cmd.append(prompt)
    try:
        r = subprocess.run(cmd, capture_output=True, text=True, timeout=CFG['timeout'])
    except subprocess.TimeoutExpired:
        return None, 'timeout'
    except FileNotFoundError:
        return None, 'opencode tidak dijumpai'
    out = (r.stdout or '').strip()
    if r.returncode:
        return None, ((r.stderr or out or 'gagal')[-200:]).strip()
    return out, ''


def _baca_cache(fail):
    try:
        with open(fail, encoding='utf-8') as f:
            simpan = json.load(f)
        if isinstance(simpan, dict) and 'data' in simpan:
            return simpan
    except Exception:
        pass
    return None


def tanya(prompt, imej=None, jenis='object', cache_key=None, konteks='',
          baca_cache=None):
    """Pulangkan (data, meta). Cuba model percuma dahulu, sandaran berbayar.

    Imej: satu laluan atau senarai laluan. Cache ikut hash prompt + isi imej.
    """
    global _FREE_MATI, _FREE_MATI_SEBAB
    if isinstance(imej, str):
        imej = [imej]
    imej = [p for p in (imej or []) if p]
    for p in imej:
        if not os.path.exists(p):
            raise FileNotFoundError(p)
    kunci = cache_key or _hash(prompt, imej, jenis)
    os.makedirs(CFG['cache'], exist_ok=True)
    fail = os.path.join(CFG['cache'], kunci + '.json')
    guna_baca = CFG['baca_cache'] if baca_cache is None else bool(baca_cache)
    model_free = CFG['model_free']
    model_bayar = CFG['model_bayar']
    k = _kunci(fail)
    try:
        if guna_baca:
            simpan = _baca_cache(fail)
            if simpan is not None:
                _log_panggilan(konteks, simpan.get('model'), True,
                               simpan.get('masa', 0), 0, '', kunci)
                return simpan['data'], {
                    'model': simpan.get('model'), 'cache': True,
                    'masa': simpan.get('masa', 0), 'cubaan': 0,
                    'fallback': '', 'cache_key': kunci}

        semua_model = list(dict.fromkeys((model_free, model_bayar)))
        ralat = []
        panggilan = 0
        fallback_sebab = ''
        if model_free != model_bayar and not _FREE_MATI:
            sebab_mati = _baca_mati(model_free)
            if sebab_mati:
                _FREE_MATI = True
                _FREE_MATI_SEBAB = sebab_mati
        for model in semua_model:
            if (model == model_free and model_free != model_bayar
                    and _FREE_MATI):
                fallback_sebab = fallback_sebab or _FREE_MATI_SEBAB
                continue
            for cubaan in range(1, CFG['cuba'] + 1):
                mula = time.time()
                out, r = _panggil_satu(model, prompt, imej)
                panggilan += 1
                data = _json_dari(out, jenis) if out else None
                if data is not None:
                    if (model == model_bayar and model_free != model_bayar
                            and not fallback_sebab and ralat):
                        fallback_sebab = ralat[0]
                    _tulis_json_atomik(fail, {
                        'model': model, 'prompt': prompt, 'imej': imej,
                        'data': data, 'masa': round(time.time() - mula, 1),
                        'cubaan': panggilan})
                    _log_panggilan(konteks, model, False,
                                   round(time.time() - mula, 1), panggilan,
                                   fallback_sebab, kunci)
                    if (model == model_bayar and model_free != model_bayar
                            and fallback_sebab and not _FREE_MATI):
                        _log_fallback(model_free, model_bayar, fallback_sebab,
                                      konteks)
                    return data, {
                        'model': model, 'cache': False,
                        'masa': round(time.time() - mula, 1),
                        'cubaan': panggilan, 'fallback': fallback_sebab[:300],
                        'cache_key': kunci}
                sebab = r or (out or 'bukan JSON')[-120:]
                ralat.append(f'{model} cubaan {cubaan}: {sebab}')
                if (model == model_free and model_free != model_bayar
                        and POLA_KUOTA.search(str(sebab))):
                    _FREE_MATI = True
                    _FREE_MATI_SEBAB = f'kuota_free: {str(sebab)[:160]}'
                    fallback_sebab = _FREE_MATI_SEBAB
                    baru = _tulis_mati(model_free, _FREE_MATI_SEBAB)
                    kunci_log = (CFG['worker'], model_free, model_bayar)
                    if baru and kunci_log not in _FALLBACK_DILOG:
                        _log_fallback(model_free, model_bayar, _FREE_MATI_SEBAB,
                                      konteks)
                        _FALLBACK_DILOG.add(kunci_log)
                    break
        _log_panggilan(konteks, 'RALAT', False, 0, panggilan,
                       ' | '.join(ralat), kunci)
        raise RuntimeError('model gagal semua: ' + ' | '.join(ralat))
    finally:
        k.close()


if __name__ == '__main__':
    import argparse
    ap = argparse.ArgumentParser()
    ap.add_argument('prompt')
    ap.add_argument('--imej', action='append')
    ap.add_argument('--jenis', choices=['object', 'list'], default='object')
    a = ap.parse_args()
    print('CFG:', {k: CFG[k] for k in ('model_free', 'model_bayar', 'cache', 'versi')})
    data, meta = tanya(a.prompt, a.imej, a.jenis)
    print(json.dumps({'meta': meta, 'data': data}, ensure_ascii=False, indent=1))
