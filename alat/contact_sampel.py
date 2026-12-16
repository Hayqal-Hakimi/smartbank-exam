#!/usr/bin/env python3
"""Jana lampiran HTML semakan sampel imej — satu kad = satu halaman penuh.

    python3 alat/contact_sampel.py

Sampel senarai di SAMPEL (fail bank/imej/...). Setiap kad ada ruang komen;
butang "Muat turun CSV" hasilkan sampel-hasil.csv (fail, komen).
"""
import html
import json
import os
import subprocess
import urllib.parse

AKAR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
THUMB = os.path.join(AKAR, 'kerja/thumb-sampel')
KELUAR = os.path.join(AKAR, 'kerja/contact-sampel.html')

# (fail relatif dalam bank/imej, tajuk pendek untuk paparan)
SAMPEL = [
    ('spmpaper/2024 Johor Bahru Matematik K2 Set 1/p13.jpg', '1. Render PDF digital bersih (halaman jawapan)'),
    ('spmpaper/MATEMATIK K2 MPSM JOHOR-2024/p13.jpg', '2. Render PDF digital bersih (soalan)'),
    ('edu/2223-kertas-2/p15.jpg', '3. Digital bersih (halaman kosong, tiada soalan)'),
    ('edu/1747-kertas-2/p11.jpg', '4. Scan kelabu berbingkai / seperti tangkap skrin'),
    ('edu/1801-kertas-2/p16.jpg', '5. Foto/scan kelabu, cahaya tak rata, bayang tepi'),
    ('spmpaper/2024 Kelantan Matematik K2/p12.jpg', '6. Scan, tembusan halaman belakang di belakang jadual'),
    ('spmpaper/2025 Perlis Matematik K2/p17.jpg', '7. Scan latar kelabu muda, garisan halus + tembusan'),
    ('edu/3244-kertas-1/p11.jpg', '8. Scan + CamScanner, ada foto raster + tanda merah'),
    ('edu/1749-paper-1/p09.jpg', '9. Scan + CamScanner, graf garis'),
    ('edu/1918-paper-1/p10.jpg', '10. Digital bersih: rajah berwarna + CamScanner + contengan ✓'),
    ('edu/2227-kertas-2/p15.jpg', '11. Halaman landskap (1200×928), rajah pokok'),
    ('edu/3428-kertas-1/p17.jpg', '12. Digital seperti tangkap skrin: pautan biru + QR promo'),
]


def main():
    os.makedirs(THUMB, exist_ok=True)
    data = []
    for i, (rel, tajuk) in enumerate(SAMPEL):
        penuh = os.path.join(AKAR, 'bank/imej', rel)
        if not os.path.exists(penuh):
            print('tiada:', rel)
            continue
        thumb = os.path.join(THUMB, f's{i:02d}.jpg')
        subprocess.run(['magick', penuh, '-resize', '520x', '-quality', '76', thumb], check=True)
        data.append({
            'fail': rel,
            'tajuk': tajuk,
            'thumb': 'thumb-sampel/' + os.path.basename(thumb),
        })
    tpl = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'contact-sampel-template.html')).read()
    open(KELUAR, 'w', encoding='utf-8').write(tpl.replace('__DATA__', json.dumps(data, ensure_ascii=False)))
    print('tulis', KELUAR, len(data), 'imej')


if __name__ == '__main__':
    main()
