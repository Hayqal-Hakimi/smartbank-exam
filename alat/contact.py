#!/usr/bin/env python3
"""Jana contact sheet kertas soalan berimej untuk semakan kebersihan manusia."""
import csv, glob, html, json, os, re, subprocess

ROOT = '/home/hayqal/Documents/projects/smartbank-study'
THUMB = os.path.join(ROOT, 'kerja/thumb')
KELUAR = os.path.join(ROOT, 'kerja/contact-sheet.html')


def slug(nama):
    return re.sub(r'-+', '-', re.sub(r'[^a-z0-9]+', '-', nama.lower())).strip('-')


def senarai():
    u = list(csv.DictReader(open(os.path.join(ROOT, 'bank/unit.csv'))))
    papers = sorted({x['kertas'] for x in u})
    hasil = []
    for p in papers:
        d = os.path.join(ROOT, 'bank', p[:-4])
        imej = sorted(glob.glob(d + '/p*.jpg'))
        if not imej:
            continue
        sumber, fail = p.split('/', 1)
        pdf = os.path.join(ROOT, 'corpus', sumber, 'soalan', fail)
        if os.path.exists(pdf):
            teks = subprocess.run(['pdftotext', pdf, '-'], capture_output=True, text=True).stdout
            if len(teks.strip()) >= 2000:
                continue  # digital, bukan calon contact sheet
        hasil.append((p, imej))
    return hasil


def main():
    os.makedirs(THUMB, exist_ok=True)
    data = []
    for p, imej in senarai():
        s = slug(p[:-4])
        kecil = os.path.join(THUMB, s + '.jpg')
        subprocess.run(['magick', imej[1] if len(imej) > 1 else imej[0],
                        '-resize', '300x', '-quality', '72', kecil], check=True)
        data.append(dict(nama=p[:-4], sumber=p.split('/')[0],
                         kecil='thumb/' + s + '.jpg',
                         imej=[os.path.relpath(x, os.path.join(ROOT, 'kerja')) for x in imej]))
    print('kertas', len(data))
    tulis(data)


def tulis(data):
    tpl = open(os.path.join(os.path.dirname(__file__), 'contact-template.html')).read()
    open(KELUAR, 'w').write(tpl.replace('__DATA__', json.dumps(data, ensure_ascii=False)))
    print('tulis', KELUAR)


if __name__ == '__main__':
    main()
