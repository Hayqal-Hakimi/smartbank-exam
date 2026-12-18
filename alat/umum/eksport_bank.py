#!/usr/bin/env python3
"""Eksport bank E6: objektif.csv + subjektif.csv daripada unit yang lulus L4.

    python3 alat/umum/eksport_bank.py --dry-run
    python3 alat/umum/eksport_bank.py --keluar-dir /tmp/opencode/eksport

Hanya unit dengan tindakan L4 `lulus_imej` atau `lulus_html` dieksport.
Unit `semak_manusia` dikekalkan di luar CSV produk. Medan skema
subjektif menunjuk crop mengikut `kerja/umum/skema-subjektif.csv`, bukan PDF
corpus.

Output lalai: bank/objektif.csv, bank/subjektif.csv dan salinan HTML produk
bank/html dengan rajah relatif (tiada fail ditulis dengan --dry-run).
Semua nilai boleh ubah: CLI > env EKSPORT_* > CFG.
"""
import argparse
import collections
import csv
import html
import json
import os
import posixpath
import re

AKAR = os.environ.get(
    'SMARTBANK_AKAR',
    os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))

CFG = {
    'unit_csv': os.environ.get('EKSPORT_UNIT_CSV', 'bank/unit-guna.csv'),
    'l4_csv': os.environ.get('EKSPORT_L4_CSV', 'kerja/umum/l4.csv'),
    'imej_panjang_csv': os.environ.get('EKSPORT_IMEJ_PANJANG', 'kerja/umum/imej-panjang.csv'),
    'kunci_csv': os.environ.get('EKSPORT_KUNCI', 'kerja/kunci.csv'),
    'kunci_betulan_csv': os.environ.get('EKSPORT_KUNCI_BETULAN', 'kerja/kunci-betulan.csv'),
    'pasangan_csv': os.environ.get('EKSPORT_PASANGAN', 'kerja/pasangan.csv'),
    'pasangan_manual_csv': os.environ.get('EKSPORT_PASANGAN_MANUAL', 'kerja/pasangan-manual.csv'),
    'skema_csv': os.environ.get('EKSPORT_SKEMA', 'kerja/umum/skema-subjektif.csv'),
    'html_dir': os.environ.get('EKSPORT_HTML_DIR', 'kerja/umum/teks'),
    'html_keluar_dir': os.environ.get('EKSPORT_HTML_KELUAR', 'bank/html'),
    'html_produk': os.environ.get('EKSPORT_HTML_PRODUK', 'bank/html'),
    'keluar_dir': os.environ.get('EKSPORT_KELUAR_DIR', 'bank'),
}

LAJUR = {
    'objektif': ['unit_id', 'kertas', 'jenis', 'bab_utama', 'bab_sampingan',
                 'markah', 'paparan', 'laluan_paparan', 'jawapan', 'status'],
    'subjektif': ['unit_id', 'kertas', 'jenis', 'bab_utama', 'bab_sampingan',
                  'markah', 'paparan', 'laluan_paparan', 'skema', 'status'],
}
LULUS = {'lulus_imej', 'lulus_html'}
HURUF_SAH = {'A', 'B', 'C', 'D'}


def _laluan(v):
    return v if os.path.isabs(v) else os.path.join(AKAR, v)


def _rel(v):
    v = str(v or '').strip()
    if not v:
        return ''
    if os.path.isabs(v):
        try:
            v = os.path.relpath(v, AKAR)
        except ValueError:
            return ''
    v = v.replace('\\', '/')
    while v.startswith('./'):
        v = v[2:]
    if v == '..' or v.startswith('../') or v.startswith('/'):
        return ''
    return v


def baca_csv(kunci, wajib=False):
    fp = _laluan(CFG[kunci])
    if not os.path.exists(fp):
        if wajib:
            raise SystemExit(f'fail tiada: {fp}')
        return []
    with open(fp, newline='', encoding='utf-8') as f:
        return list(csv.DictReader(f))


def nama_folder(unit_id):
    return re.sub(r'[^A-Za-z0-9#-]+', '-', unit_id).strip('-')


def pecah_kertas(kertas):
    bagian = str(kertas or '').split('/', 1)
    if len(bagian) == 2:
        return bagian[0], os.path.splitext(bagian[1])[0]
    return '', os.path.splitext(bagian[0])[0]


def kunci_kertas(kertas):
    return os.path.splitext(os.path.basename(str(kertas or '').strip()))[0]


def no_soalan(unit_id):
    m = re.search(r'#(\d+)$', str(unit_id or '').strip())
    return int(m.group(1)) if m else None


def muat_kunci():
    kunci, betulan = {}, {}
    for r in baca_csv('kunci_csv'):
        try:
            n = int(str(r.get('soalan', '')).strip())
        except (TypeError, ValueError):
            continue
        h = str(r.get('huruf', '')).strip().upper()
        if h in HURUF_SAH:
            kunci[(kunci_kertas(r.get('kertas')), n)] = h
    for r in baca_csv('kunci_betulan_csv'):
        try:
            n = int(str(r.get('soalan', '')).strip())
        except (TypeError, ValueError):
            continue
        h = str(r.get('huruf', '')).strip().upper()
        if h in HURUF_SAH:
            betulan[(kunci_kertas(r.get('kertas')), n)] = h
    return kunci, betulan


def muat_pasangan():
    """Nama kertas yang mempunyai calon skema; crop menentukan status akhir."""
    semua = set()
    for kunci in ('pasangan_csv', 'pasangan_manual_csv'):
        for r in baca_csv(kunci):
            k = os.path.basename(str(r.get('kertas', '')).strip())
            if k and str(r.get('skema', '')).strip():
                semua.add(k)
    return semua


def sediakan_html(row, tulis):
    """Salin HTML produk dan gantikan placeholder dengan rajah relatif."""
    uid = row['unit_id']
    src, stem = pecah_kertas(row.get('kertas'))
    folder = '/'.join([src, stem, nama_folder(uid)])
    sumber = os.path.join(_laluan(CFG['html_dir']), folder, 'unit.html')
    fail_json = os.path.join(_laluan(CFG['html_dir']), folder, 'unit.json')
    asas_keluar = _rel(CFG['html_produk'])
    if not asas_keluar:
        return 'html', '', 'html_laluan_tidak_sah'
    keluar_rel = '/'.join([asas_keluar, folder, 'unit.html'])
    if not os.path.isfile(sumber) or not os.path.isfile(fail_json):
        return 'html', '', 'html_hilang'
    try:
        with open(sumber, encoding='utf-8') as f:
            isi = f.read()
        with open(fail_json, encoding='utf-8') as f:
            meta = json.load(f)
    except (OSError, ValueError):
        return 'html', '', 'html_hilang'

    for r in meta.get('rajah', []):
        rid = str(r.get('id', ''))
        fail = _rel(r.get('fail'))
        if not rid:
            continue
        if not fail:
            # item tanpa fail (jadual HTML / bbox tidak sah): buang placeholder kosong
            isi = re.sub(r'<figure\b[^>]*\bdata-rajah=["\']' + re.escape(rid) +
                         r'["\'][^>]*>\s*</figure>', '', isi, flags=re.I)
            continue
        if not os.path.isfile(_laluan(fail)):
            return 'html', '', 'html_rajah_hilang'
        pola = re.compile(r'<figure\b[^>]*\bdata-rajah=["\']' + re.escape(rid) +
                          r'["\'][^>]*>\s*</figure>', re.I)
        href = posixpath.relpath(fail, posixpath.dirname(keluar_rel))
        ganti = (f'<figure data-rajah="{html.escape(rid, quote=True)}">'
                 f'<img src="{html.escape(href, quote=True)}" '
                 f'alt="Rajah {html.escape(rid)}"></figure>')
        isi, bil = pola.subn(ganti, isi, count=1)
        if bil != 1:
            return 'html', '', 'html_placeholder_hilang'

    if tulis:
        keluar = os.path.join(_laluan(CFG['html_keluar_dir']), folder, 'unit.html')
        os.makedirs(os.path.dirname(keluar), exist_ok=True)
        tmp = keluar + f'.tmp-{os.getpid()}'
        try:
            with open(tmp, 'w', encoding='utf-8') as f:
                f.write(isi)
            os.replace(tmp, keluar)
        finally:
            if os.path.exists(tmp):
                os.remove(tmp)
    return 'html', keluar_rel, 'ada_html'


def paparan_unit(row, l4, imej_log, tulis=False):
    uid = row['unit_id']
    tindakan = str(l4.get('tindakan', '')).strip()
    entri = imej_log.get(uid)
    if tindakan != 'lulus_html' and entri and str(entri.get('ok', '')).strip() == '1':
        laluan = _rel(entri.get('keluar', ''))
        if laluan and os.path.isfile(_laluan(laluan)):
            return 'imej', laluan, 'ada_imej'
    if tindakan == 'lulus_html':
        return sediakan_html(row, tulis)
    return 'imej', '', 'imej_panjang_hilang'


def jawapan_objektif(row, kunci, betulan):
    key = (kunci_kertas(row.get('kertas')), no_soalan(row.get('unit_id')))
    if key in betulan:
        return betulan[key], 'kunci-betulan'
    if key in kunci:
        return kunci[key], 'kunci'
    h = str(row.get('jawapan', '')).strip().upper()
    if h in HURUF_SAH:
        return h, 'unit-guna'
    return '', ''


def tulis_csv(laluan, lajur, rows):
    os.makedirs(os.path.dirname(laluan) or '.', exist_ok=True)
    tmp = laluan + f'.tmp-{os.getpid()}'
    try:
        with open(tmp, 'w', newline='', encoding='utf-8') as f:
            w = csv.DictWriter(f, fieldnames=lajur)
            w.writeheader()
            w.writerows(rows)
        os.replace(tmp, laluan)
    finally:
        if os.path.exists(tmp):
            try:
                os.remove(tmp)
            except OSError:
                pass


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--dry-run', action='store_true',
                    help='tunjuk ringkasan tanpa menulis CSV')
    for k in CFG:
        ap.add_argument('--' + k.replace('_', '-'), dest='cfg_' + k, default=None)
    args = ap.parse_args()
    for k in CFG:
        v = getattr(args, 'cfg_' + k)
        if v is not None:
            CFG[k] = v

    print('EKSPORT-BANK CFG:', {k: CFG[k] for k in sorted(CFG)}, flush=True)

    unit_rows = baca_csv('unit_csv', wajib=True)
    l4 = {r['unit_id']: r for r in baca_csv('l4_csv', wajib=True)
          if r.get('unit_id')}
    imej_log = {r['unit_id']: r for r in baca_csv('imej_panjang_csv')
                if r.get('unit_id')}
    kunci, betulan = muat_kunci()
    ada_pasangan = muat_pasangan()
    skema_log = {r['unit_id']: r for r in baca_csv('skema_csv')
                 if r.get('unit_id')}

    kira_tindakan = collections.Counter()
    kira_status = {'objektif': collections.Counter(),
                   'subjektif': collections.Counter()}
    kira_sumber = collections.Counter()
    kira_paparan = collections.Counter()
    keluar = {'objektif': [], 'subjektif': []}
    keluar_dir = _laluan(CFG['keluar_dir'])

    for row in unit_rows:
        uid = row.get('unit_id', '')
        l = l4.get(uid)
        if not l:
            kira_tindakan['tiada_l4'] += 1
            continue
        tindakan = str(l.get('tindakan', '')).strip()
        kira_tindakan[tindakan] += 1
        diterima = tindakan in LULUS
        jenis = str(row.get('jenis', '')).strip()
        if jenis not in LAJUR:
            kira_tindakan['jenis_tidak_dikenali'] += 1
            continue
        paparan, laluan_paparan, status_paparan = paparan_unit(
            row, l, imej_log, tulis=not args.dry_run)
        kira_paparan[status_paparan] += 1
        baris = {
            'unit_id': uid,
            'kertas': row.get('kertas', ''),
            'jenis': jenis,
            'bab_utama': row.get('bab_utama', ''),
            'bab_sampingan': row.get('bab_sampingan', ''),
            'markah': row.get('markah', ''),
            'paparan': paparan,
            'laluan_paparan': laluan_paparan,
        }
        if jenis == 'objektif':
            jawapan, sumber = jawapan_objektif(row, kunci, betulan)
            if sumber:
                kira_sumber[sumber] += 1
            status = ('ok' if (diterima and jawapan and
                              status_paparan in {'ada_imej', 'ada_html'})
                      else 'semak_manusia')
            baris.update(jawapan=jawapan, status=status)
        else:
            kertas_nama = os.path.basename(row.get('kertas', ''))
            entri = skema_log.get(uid, {})
            skema_crop = _rel(entri.get('keluar', ''))
            if not skema_crop or not os.path.isfile(_laluan(skema_crop)):
                skema_crop = ''
            if (not diterima or
                    status_paparan not in {'ada_imej', 'ada_html'}):
                status = 'semak_manusia'
            elif skema_crop and entri.get('status') == 'ok':
                status = 'ada_skema'
            elif skema_crop or kertas_nama in ada_pasangan:
                status = 'semak_manusia'
            else:
                status = 'tiada_skema'
            baris.update(skema=skema_crop, status=status)
        kira_status[jenis][baris['status']] += 1
        keluar[jenis].append(baris)

    print('unit-guna:', len(unit_rows), '| tindakan:', dict(sorted(kira_tindakan.items())))
    print('jawapan objektif sumber:', dict(sorted(kira_sumber.items())))
    print('paparan:', dict(sorted(kira_paparan.items())))
    print('eksport objektif:', len(keluar['objektif']),
          dict(sorted(kira_status['objektif'].items())))
    print('eksport subjektif:', len(keluar['subjektif']),
          dict(sorted(kira_status['subjektif'].items())))
    print('keluar:', keluar_dir)

    if args.dry_run:
        print('DRY-RUN: tiada fail ditulis')
        return
    for jenis in ('objektif', 'subjektif'):
        fp = os.path.join(keluar_dir, jenis + '.csv')
        tulis_csv(fp, LAJUR[jenis], keluar[jenis])
        print('tulis:', fp, len(keluar[jenis]))


if __name__ == '__main__':
    main()
