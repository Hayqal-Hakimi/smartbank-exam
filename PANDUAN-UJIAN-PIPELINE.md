# Panduan ujian pipeline SmartBank

**Untuk:** AI penguji bebas  
**Tarikh:** 2026-12-17  
**Skop:** `bank/data`, `bank/scripts` dan pipeline `alat/` sahaja; web UI di luar skop.

## 1. Arahan utama kepada AI penguji

1. **Uji, jangan baiki kod.** Jika ujian gagal, catat bukti dan berhenti pada peringkat itu. Jangan tukar ambang, tambah patch nama fail, atau ubah expected output semata-mata untuk menjadikan ujian hijau.
2. **Jangan panggil model AI.** Tiada L3/L4a baharu, Paddle serentak, atau larian semula 665 panggilan model. Semua ujian di bawah menggunakan fungsi deterministik, OCR tempatan apabila perlu, dan fail sedia ada.
3. **Jangan tulis ke corpus atau data produk semasa dry-run.** `corpus/`, `bank/unit.csv`, `bank/unit-guna.csv`, `bank/imej/`, `bank/imej-panjang/`, `kerja/boundary.csv` dan `kerja/umum/l4.csv` ialah input. Output ujian mesti pergi ke folder sementara.
4. **Baca keputusan dahulu:**
   - `~/Documents/brainQ/decisions/smartbank-penanda-keras-imej-dahulu.md`
   - `~/Documents/brainQ/decisions/smartbank-fasa-umum-pecah-objektif-subjektif.md`
5. **Kejayaan bermaksud kertas selesai**, bukan sekadar lebih banyak unit lulus gerbang. Imej asal/upscale/buang watermark ialah laluan lalai; HTML hanya diterima dengan bukti dan keputusan manusia.
6. **Bukti wajib:** simpan perintah sebenar, RC, output ringkas, laluan artifak, dan bilangan sebelum/selepas. Jangan tulis “OK” tanpa output.
7. Jika nama flag dalam panduan ini tidak sepadan dengan implementasi, baca `--help` dan blok `CFG`. Gunakan flag/env yang benar-benar tersedia. **Jangan reka flag.** Jika tiada cara mengalihkan output ke folder ujian, tanda `BLOCKED`, jangan jalankan ke output produk.
8. Ujian visual mesti benar-benar membuka imej/crop. Metrik OCR atau saiz fail sahaja tidak cukup.

## 2. Definisi keputusan ujian

- `LULUS` — semua kriteria dan bukti dipenuhi.
- `GAGAL` — kriteria tidak dipenuhi; sertakan contoh ID dan artifak.
- `BLOCKED` — alat/flag/input tiada atau langkah akan menyentuh data produk; jangan paksa jalan.
- `BAKI SUMBER` — sumber asal memang rosak/kabur dan pemprosesan tidak memburukkannya. Ini bukan `LULUS` pemulihan.

## 3. Persediaan selamat dan baseline

### 3.1 Sediakan ruang bukti

```bash
set -euo pipefail
export SMARTBANK_ROOT="${SMARTBANK_ROOT:-$HOME/Documents/projects/smartbank-study}"
export REPO="$SMARTBANK_ROOT/repo"
export UJI="$(mktemp -d /tmp/opencode/smartbank-ujian-XXXXXX)"
export PYTHONDONTWRITEBYTECODE=1
export OMP_THREAD_LIMIT=1
printf 'ROOT=%s\nREPO=%s\nUJI=%s\n' "$SMARTBANK_ROOT" "$REPO" "$UJI" | tee "$UJI/konfigurasi.txt"
cd "$SMARTBANK_ROOT"
test -d alat -a -d bank -a -d kerja -a -d corpus
test -d "$REPO/.git"
```

**Lulus jika:** semua laluan wujud dan `UJI` berada di `/tmp/opencode/`.

### 3.2 Rakam versi dan keadaan awal

```bash
{
  date -Is
  git -C "$REPO" status --short
  git -C "$REPO" rev-parse HEAD
  python3 --version
  magick -version | head -n 2
  tesseract --version | head -n 2
  pdfinfo -v 2>&1 | head -n 1
} | tee "$UJI/persekitaran.txt"
```

Salin baseline ke folder bukti, **bukan** mengubah asal:

```bash
cp -a kerja/boundary.csv bank/unit.csv bank/unit-guna.csv \
  kerja/umum/l4.csv kerja/umum/semak-manusia.csv "$UJI/"
sha256sum kerja/boundary.csv bank/unit.csv bank/unit-guna.csv \
  kerja/umum/l4.csv kerja/umum/semak-manusia.csv > "$UJI/baseline.sha256"
```

### 3.3 Bilangan baseline yang mesti direkod

Gunakan Python `csv.DictReader`; jangan kira dengan `wc -l` kerana medan CSV boleh mengandungi baris baharu.

```bash
python3 - <<'PY' | tee "$UJI/baseline-bilangan.txt"
import csv
from collections import Counter
from pathlib import Path
root = Path(__import__('os').environ['SMARTBANK_ROOT'])
for rel in ['bank/unit-guna.csv', 'kerja/umum/l4.csv', 'kerja/umum/semak-manusia.csv']:
    with (root / rel).open(newline='', encoding='utf-8') as f:
        rows = list(csv.DictReader(f))
    print(rel, 'baris=', len(rows), 'lajur=', list(rows[0]) if rows else [])
    if rel.endswith('unit-guna.csv'):
        print('  jenis=', dict(Counter(r.get('jenis', '') for r in rows)))
    if rel.endswith('l4.csv'):
        print('  tindakan=', dict(Counter(r.get('tindakan', '') for r in rows)))
PY
```

**Rujukan baseline sebelum delta:** 3,360 unit; 2,218 objektif + 1,142 subjektif; L4 ada 41 `lulus_html` automatik dan 23 giliran manusia. Selepas pembetulan sempadan, bilangan unit delta boleh berubah secara munasabah — jangan paksa angka lama jika unit baharu memang sah.

### 3.4 Pagar keselamatan akhir setiap peringkat

```bash
sha256sum -c "$UJI/baseline.sha256" | tee "$UJI/input-masih-asal.txt"
```

Jika checksum input berubah padahal perintah sepatutnya dry-run: **GAGAL, berhenti serta-merta**. Jangan pulangkan daripada salinan tanpa semakan Hayqal.

---

## 4. U0 — Sintaks, skop perubahan dan konfigurasi

### U0.1 Sintaks tanpa menghasilkan `__pycache__`

```bash
python3 - <<'PY' | tee "$UJI/u0-sintaks.txt"
import ast
from pathlib import Path
import os
root = Path(os.environ['SMARTBANK_ROOT'])
files = [root/'alat/agih.py', root/'alat/umum/l2_bersih.py',
         root/'alat/umum/imej_panjang.py', root/'alat/umum/l4_semak.py']
for p in files:
    ast.parse(p.read_text(encoding='utf-8'), filename=str(p))
    print('OK', p.relative_to(root))
PY
```

### U0.2 Semak diff kod

```bash
diff -ru --exclude='__pycache__' "$REPO/alat" alat > "$UJI/diff-alat.txt" || true
git -C "$REPO" diff --stat | tee "$UJI/git-diff-stat.txt"
git -C "$REPO" diff --check | tee "$UJI/git-diff-check.txt"
```

Semak bahawa perubahan hanya pada modul yang diminta. Tiada kredensial, path pengguna baharu yang dihardcode, nama kertas sebagai patch khas, atau perubahan web UI.

### U0.3 Buktikan override konfigurasi

Bagi setiap modul yang diubah, pilih **satu nilai laluan** dan **satu nilai angka**. Uji dua nilai berbeza melalui CLI dan env, kemudian pastikan output `CFG` mencetak nilai akhir yang betul. Keutamaan mesti:

```text
CLI flag > env var > fail config (jika ada) > default
```

Contoh L2, menggunakan output sementara:

```bash
L2_PUTIH=96 L2_KELUAR="$UJI/l2-env" L2_LOG="$UJI/l2-env.csv" \
  python3 alat/umum/l2_bersih.py --help > "$UJI/l2-help.txt"
```

Kemudian jalankan satu halaman dengan nilai CLI yang berbeza mengikut `--help`. Hanya menjalankan `--help` membuktikan parsing, **bukan** pemprosesan; ujian imej sebenar dibuat di U2.

**Lulus U0 jika:** sintaks sah, `git diff --check` bersih, konfigurasi bercetak, dan tiada output dry-run masuk ke produk.

---

## 5. U1 — Sempadan soalan `alat/agih.py`

Semua ujian fungsi berikut hanya membaca kod dan teks OCR. Jangan jalankan `agih.py semua`, `bab`, `model`, atau `potong`.

### U1.1 Halaman rumus tidak menjadi soalan

Buat fixture dengan halaman `RUMUS MATEMATIK` bernombor formula 1–18, diikuti halaman soalan sebenar 1–6. Gunakan `cari_permulaan()` secara langsung:

```bash
python3 - <<'PY' | tee "$UJI/u1-rumus.txt"
import importlib.util, os
p = os.path.join(os.environ['SMARTBANK_ROOT'], 'alat/agih.py')
spec = importlib.util.spec_from_file_location('agih_uji', p)
a = importlib.util.module_from_spec(spec); spec.loader.exec_module(a)
rumus = ['RUMUS MATEMATIK'] + [f'{i} Formula matematik nombor {i}' for i in range(1, 19)]
soalan = ['Jawab semua soalan'] + [
    f'{i} Rajah menunjukkan satu situasi. Tentukan jawapan yang betul?' for i in range(1, 7)
]
starts = a.cari_permulaan([(1, '\n'.join(rumus)), (2, '\n'.join(soalan))])
print('starts=', starts)
assert [n for _, _, n in starts] == list(range(1, 7)), starts
assert all(h == 2 for _, h, _ in starts), starts
print('LULUS: formula 1..18 tidak diterima; soalan 1..6 kekal')
PY
```

### U1.2 Urutan, jurang OCR dan resync

Gunakan fixture berasingan untuk memastikan satu kes tidak menutup kes lain:

1. `1,2,3,4` → semua diterima.
2. `1,2,4,5` → satu nombor tercicir diterima mengikut toleransi sedia ada.
3. Nombor rawak besar di antara `2` dan `3` pada halaman baharu → pemprosesan boleh resync ke `3,4`; rawak itu tidak menelan baki kertas.
4. `9 ialah faktor bagi ...` di tengah ayat → bukan permulaan soalan.
5. Nombor halaman diikuti kod kertas seperti `1449/1` → bukan permulaan soalan.
6. Awalan OCR K2 seperti `L Untuk 6 Dalam Rajah ...` → nombor 6 ditemui melalui fallback lembut hanya jika corak ketat tidak cukup.

Rekod `starts` sebenar bagi setiap fixture. Jangan hanya menguji regex; ujian mesti melalui `cari_permulaan()` supaya pemilihan sauh dan urutan turut diuji.

### U1.3 Regresi kertas sebenar tanpa menulis CSV

Baca `teks_kertas()` dan `cari_permulaan()` untuk kertas sasaran yang disebut dalam audit:

- `edu/1728-kertas-2`
- `1737-paper-1`
- `1733-paper-1`
- `2025 Selangor Matematik K1`
- `2024 Negeri Sembilan Matematik K1`

Cari `src` dan `stem` sebenar daripada `kerja/boundary.csv`; jangan meneka ejaan. Bagi setiap kertas, simpan senarai `(nombor, halaman)` dan semak:

1. tiada permulaan datang daripada halaman yang bertajuk rumus;
2. nombor menaik mengikut toleransi yang disahkan;
3. tiada satu unit menelan baki kertas tanpa sebab;
4. halaman mula/tamat tidak mundur;
5. unit lama yang sudah betul tidak hilang.

### U1.4 Dry-run seluruh sempadan dan diff

Gunakan mod dry-run/output baharu yang disediakan implementasi untuk menulis:

- `$UJI/boundary-baru.csv`
- `$UJI/ringkasan-sempadan-baru.json`

Jika tiada output override: `BLOCKED`; **jangan** jalankan `python3 alat/agih.py sempadan` kerana ia menulis `kerja/boundary.csv` produk.

Bandingkan lama/baru mengikut `unit_id`, `kertas`, `halaman`, `markah`, `status`. Hasilkan CSV diff dengan kategori:

- `tidak_berubah`
- `sempadan_dibaiki`
- `unit_baharu`
- `unit_hilang`
- `perubahan_tidak_dijangka`

Semak khusus bahawa pembuangan formula tidak menghapus soalan sebenar bernombor 1–18 pada halaman lain.

**Lulus U1 jika:** ujian fixture dan kertas sebenar lulus, setiap unit hilang ada penjelasan kandungan, dan checksum baseline kekal sah.

---

## 6. U2 — Pembersihan imej L2 dan rata bersyarat

### U2.1 Sediakan sampel sebelum/selepas

Cari laluan sebenar bagi sampel audit berikut di bawah `bank/imej/`:

| Kes | Apa yang mesti dibuktikan |
|---|---|
| Perlis p14, p22, p36 | Lorekan/graf nipis tidak diputihkan oleh `rata`. |
| `1805/p18` | Teks nipis tidak semakin hilang; OCR/metrik tidak dinilai bersendirian. |
| Perlis p19 watermark/promo | Promo dibuang, header/footer SULIT/kod/hak cipta kekal. |
| `1801/p06` | Sumber kabur tidak dijanjikan pulih; output tidak lebih teruk. |
| Satu halaman normal yang sudah baik | Tiada regresi daripada laluan baharu. |

Gunakan `find` dan rekod laluan relatif. Jangan hardcode stem dalam kod produk; nama di sini hanya fixture ujian.

Jalankan L2 dengan `L2_KELUAR="$UJI/bersih"` dan `L2_LOG="$UJI/l2.csv"` (atau nama override sebenar dalam `CFG`). Simpan versi lama dan baharu dalam direktori berasingan. Jangan timpa `kerja/umum/bersih/`.

### U2.2 Ujian kekalkan dakwat nipis

Untuk setiap crop graf/teks nipis:

1. Buka sumber, output lama dan output baharu sebelah menyebelah pada skala 100%.
2. Pastikan garis graf, titik paksi, label, pecahan, indeks dan tanda negatif masih kelihatan.
3. Bandingkan OCR sebelum/selepas sebagai bukti sokongan sahaja:

```bash
tesseract SUMBER "$UJI/ocr-sumber" -l eng --psm 6
tesseract OUTPUT_BARU "$UJI/ocr-baru" -l eng --psm 6
```

4. Jika metrik yakin turun tetapi kandungan visual kekal, laporkan kedua-duanya; jangan auto-gagal pada skor kosmetik. Jika garis hilang secara visual, `GAGAL` walaupun skor OCR naik.

### U2.3 Ujian kawalan sintetik

Cipta imej ujian di `$UJI` dengan latar tidak sekata, teks hitam, satu garis kelabu nipis dan satu rajah graf. Proses menggunakan laluan `rata`. Kawalan mesti menunjukkan:

- garis nipis tidak hilang;
- teks hitam kekal;
- latar menjadi lebih sekata tanpa memutihkan dakwat;
- imej tanpa keperluan `rata` tidak dipaksa melalui `rata`.

Simpan imej input/output dan nilai `rad_skala`/`blur` yang digunakan. Uji sekurang-kurangnya dua nilai konfigurasi untuk membuktikan tiada nilai tetap tersembunyi; konfigurasi `putih`/`rata_tinta` lama sudah dibuang dan tidak boleh muncul semula.

### U2.4 Watermark dan kandungan dilindungi

Bandingkan crop empat kawasan: header, footer, kandungan soalan dan promo. Lulus hanya jika:

- promo/watermark sasaran hilang;
- SULIT, kod kertas dan hak cipta kekal;
- tiada segi putih besar menutup soalan/rajah bersebelahan;
- tiada pembuangan PDF/QDF baharu diperkenalkan.

**Lulus U2 jika:** semua kandungan soalan kekal, watermark sasaran dibuang, dan `1801/p06` dilabel jujur sebagai `BAKI SUMBER` jika kabur asal masih ada.

---

## 7. U3 — Putaran halaman dua gerbang

### U3.1 Kawalan sintetik

Sediakan halaman teks berbilang baris yang jelas, kemudian hasilkan versi 0°, 90°, 180°, 270° menggunakan ImageMagick di `$UJI`. Jangan gunakan satu baris teks sahaja kerana OSD tidak stabil.

Bagi setiap versi, rekod:

- sudut OSD dan keyakinan;
- hasil OCR sebelum putaran;
- hasil OCR selepas putaran;
- sudut akhir yang dipilih;
- imej output.

### U3.2 Dua gerbang wajib

1. Putaran hanya dilaksanakan jika pengesanan orientasi cukup yakin **dan** OCR selepas putaran lebih baik/mengesahkan orientasi.
2. Halaman 0° yang sudah betul mesti kekal 0°.
3. Positif palsu seperti `1801/p06` tidak boleh diputar hanya kerana OSD bukan sifar.
4. Halaman kabur/kosong/berselerak mesti `semak_manusia` atau kekal asal dengan nota, bukan dipaksa putar.
5. Semakan visual akhir memastikan teks tegak, tiada kandungan terpotong, dan dimensi tidak menjadi 0.

Jalankan pada sampel calon putaran sebenar dari audit, dengan output ke `$UJI/putar`. Jangan ubah `bank/imej/`.

**Lulus U3 jika:** keempat-empat orientasi kawalan dikenal pasti dengan betul, kawalan tegak tidak berubah, dan tiada putaran berlaku dengan satu isyarat sahaja.

---

## 8. U4 — Pendua bersebelahan dan imej panjang

### U4.1 Ujian senarai halaman

Uji logik pengasingan halaman dengan senarai sintetik:

| Input | Expected |
|---|---|
| `A,A,A,B` | `A,B` |
| `A,B,B,C` | `A,B,C` |
| `A,B,A` | `A,B,A` — pendua tidak bersebelahan mesti kekal |
| `A,B,C` | tiada perubahan |

Ini menguji punca umum pendua-3; jangan crop koordinat khusus fail.

### U4.2 Kes sebenar `edu/1728-kertas-2`

Bina semula hanya imej panjang unit terjejas ke `$UJI/imej-panjang`, menggunakan CSV unit dan direktori output sandaran/override. Buktikan:

1. tiga salinan halaman bersebelahan menjadi satu salinan;
2. halaman berbeza selepasnya masih ada dan mengikut susunan;
3. ruang jawapan yang sah tidak dibuang;
4. imej panjang boleh dibuka, lebar konsisten dan bukan kosong;
5. tiada crop Y yang memotong soalan/header/footer;
6. unit `#10` tidak lagi menelan baki secara salah; unit lain tidak hilang.

### U4.3 Integriti semua imej panjang sasaran

Selepas delta sahaja dijana, gabungkan artifak lama yang tidak berubah dengan delta baharu dalam folder staging. Untuk setiap `unit_id` dalam `bank/unit-guna.csv` versi staging:

- tepat satu laluan imej panjang;
- fail wujud dan >1 KB;
- `magick identify` berjaya;
- bilangan halaman sumber sepadan selepas dedua bersebelahan;
- tiada unit dengan `paparan=html` automatik lama yang masih dirujuk sebagai imej tanpa proses semula.

```bash
python3 - <<'PY' > "$UJI/u4-identify-gagal.txt"
# Penguji: jana senarai fail daripada CSV staging, bukan daripada glob bank lama.
# Jalankan magick identify satu per satu dan catat fail + stderr jika gagal.
PY
```

Jangan gunakan skrip kosong di atas sebagai bukti; ia menunjukkan bentuk output sahaja. Buktikan bilangan diperiksa = bilangan unit staging.

**Lulus U4 jika:** 30 halaman pendua-3 terdahulu selesai mengikut punca umum, semua imej produk staging sah, dan tiada kehilangan halaman sah.

---

## 9. U5 — Penyelarasan keputusan manusia dan L4

### U5.1 Semak input keputusan

Baca `kerja/umum/semak-manusia.csv` dan sahkan:

- 23 `unit_id` unik;
- setiap ID wujud dalam `l4.csv`;
- 22 keputusan imej dan satu pengecualian manusia HTML;
- pengecualian ialah `spmpaper:2025 Selangor Matematik K1#14` mengikut keputusan manusia awal.

**Perhatian:** nasib akhir `#14` selepas sempadan dibaiki masih persoalan terbuka dalam nota penanda keras. Jangan menukarnya tanpa keputusan Hayqal. Laporkan sebagai `BLOCKED-KEPUTUSAN` jika implementasi memerlukan pilihan itu sekarang.

### U5.2 Overlay ke salinan, bukan log asal

Salin `l4.csv` ke `$UJI/l4-selepas.csv`. Jalankan fungsi/CLI overlay dengan output ke salinan ini. Semak:

1. 41 `lulus_html` automatik lama kembali ke laluan imej; ia tidak boleh kekal HTML hanya kerana L4a lama lulus.
2. 22 keputusan manusia imej dipadankan mengikut `unit_id`, bukan susunan baris.
3. Satu pengecualian manusia tidak tertulis sebagai `terima_imej` akibat lalai CSV.
4. Tiada panggilan model dan tiada penilaian semula 3,360 unit.
5. Semua baris lain kekal sama kecuali medan yang memang perlu menyatakan laluan/keputusan.
6. Setiap unit akhir mempunyai satu keputusan terminal yang sah; tiada baris kosong/pendua.
7. `l4.csv` asal kekal sebagai log audit sehingga diff diluluskan.

Hasilkan `$UJI/l4-diff.csv` dengan lajur `unit_id`, `sebelum`, `selepas`, `sebab`.

**Lulus U5 jika:** bilangan dan ID overlay tepat, 41 HTML automatik tidak bocor, dan perubahan di luar set sasaran ialah sifar.

---

## 10. U6 — Eksport objektif dan subjektif (E6)

Eksport mesti dibuat ke `$UJI/eksport/`, bukan terus ke `bank/`.

### U6.1 Skema CSV dan keahlian unit

Untuk `objektif.csv` dan `subjektif.csv`:

1. UTF-8 dan header konsisten.
2. Setiap baris mempunyai `unit_id`, `kertas`, `jenis`, laluan paparan, dan medan jawapan/skema yang berkaitan.
3. Tiada `unit_id` pendua dalam atau merentas dua CSV.
4. Kesatuan kedua-dua CSV = set `unit_id` produk staging.
5. `objektif.csv` hanya objektif; `subjektif.csv` hanya subjektif.
6. Semua laluan imej/HTML yang dirujuk wujud dan boleh dibuka. Eksport membaca sumber daripada `kerja/umum/teks`, kemudian menulis salinan produk di laluan fizikal `--html-keluar-dir` (lalai `bank/html`); medan CSV menggunakan laluan logikal `--html-produk` (lalai `bank/html`). Untuk staging, tetapkan `--html-keluar-dir "$UJI/eksport/html"` tanpa menulis `bank/` sebenar.
7. Setiap `<figure data-rajah="rNN"></figure>` yang mempunyai fail dalam `unit.json` diganti dengan `<img>` relatif kepada `bank/rajah`; buka HTML dan pastikan setiap `src` wujud. Rajah hilang atau placeholder tidak sepadan mesti menjadi `semak_manusia`, bukan `ok`/`ada_skema`.
8. Medan `skema` subjektif menunjuk hasil dalam `bank/skema-subjektif` mengikut `unit_id` dalam `kerja/umum/skema-subjektif.csv`, bukan PDF asal dalam corpus. Halaman penuh fallback boleh dirujuk tetapi statusnya mesti `semak_manusia`.
9. Uji satu salinan staging dengan fail paparan/rajah/skema dipadam: laluan dan status tidak boleh kekal `ok`/`ada_skema` dengan rujukan rosak.
10. Tiada laluan mutlak mesin pembangun dalam CSV; gunakan laluan relatif produk.
11. Baseline awal ialah 2,218 + 1,142 = 3,360. Jika delta sempadan mengubahnya, jumlah baharu mesti sama dengan `unit-guna.csv` staging dan perubahan diterangkan oleh diff U1.

Skrip pengesahan mesti menggunakan `csv.DictReader`, bukan kiraan baris mentah.

### U6.2 Kunci objektif

1. Semua jawapan berada dalam domain A–D atau nilai kosong yang ditanda jujur untuk semakan.
2. Tiada jawapan objektif diletak dalam medan skema subjektif atau sebaliknya.
3. Khusus Johor K1 Set 2: 39/39 kunci A–D kekal lengkap.
4. Unit tanpa kunci tidak direka; catat `semak_manusia`/status yang diputuskan implementasi.
5. Semak bahawa perubahan sempadan tidak memadankan kunci lama kepada nombor soalan baharu secara senyap. Ini gerbang penting: jika nombor unit berubah, pemetaan kunci mesti dibina semula atau ditanda untuk semakan.

### U6.3 Pemetaan skema subjektif

1. 79 kertas subjektif sasaran mempunyai pasangan skema atau status kekurangan yang jelas.
2. `kerja/pasangan.csv` mempunyai 81 baris untuk 79 kertas kerana dua calon tambahan; jangan ambil baris pertama secara buta.
3. Kes Johor Bahru Set 2 tidak boleh dipadankan senyap kepada Set 1 Skema.
4. Kes 1924/1926 dengan dua calon mesti diselesaikan oleh pemetaan eksplisit/bukti, bukan susunan CSV.
5. Setiap skema yang dipadankan merujuk kertas, set dan tahun yang betul.

### U6.4 Crop skema dan pagar lajur X

Untuk setiap unit subjektif dengan skema:

- crop meliputi seluruh jawapan unit, bukan soalan seterusnya;
- nombor/bahagian sepadan dengan unit;
- pagar lajur X kiri digunakan supaya kod seperti `K1`, `P1`, `N1` tidak disalah tafsir sebagai koordinat Y;
- nombor halaman bersendirian dalam margin atas/bawah tidak menjadi sauh soalan;
- penamat crop dicari daripada semua sauh skema: jika unit `#4–#6` tidak dieksport, crop `#3` mesti berhenti di `#4`, bukan di unit eksport seterusnya;
- kegagalan satu unit tidak menukar unit lain dalam kertas sama kepada `gagal`;
- tiada ralat Y bagi 1,462 kod yang disebut audit;
- imej crop boleh dibuka, bukan 0 piksel, dan tidak memotong markah/nota;
- jika sempadan skema tidak pasti, status semakan digunakan — jangan crop rawak.

Buka sekurang-kurangnya:

- semua crop yang gagal validasi;
- semua kes dua calon;
- sampel rawak sekurang-kurangnya 10 crop biasa;
- contoh yang mengandungi kod `K1/P1/N1`.

**Lulus U6 jika:** keahlian CSV tepat, kunci tidak salah peta, pasangan skema disahkan, dan semua crop lulus validasi mekanikal serta sampel visual.

---

## 11. U7 — Ujian integrasi akhir staging

Jangan jalankan seluruh pipeline. Gabungkan output lama yang tidak berubah + output delta yang sudah lulus ke satu staging di `$UJI/staging`.

### U7.1 Bilangan dan rujukan

Sahkan:

1. set unit produk = set keputusan L4 akhir = kesatuan dua CSV eksport;
2. tiada ID pendua atau yatim;
3. setiap unit ada imej panjang sah, kecuali HTML manusia yang benar-benar diputuskan;
4. semua fail paparan dan skema wujud;
5. semua objektif mempunyai kunci/status jujur;
6. semua subjektif mempunyai skema/status jujur;
7. tiada `semak_manusia` baharu yang hanya disebabkan metrik kosmetik;
8. baki kegagalan sumber disenaraikan berasingan, tidak dipaksa `LULUS`.

### U7.2 Semakan visual hujung-ke-hujung

Bina contact sheet atau buka satu per satu untuk:

- 48 unit gergasi lama (>3 halaman) yang terjejas sempadan;
- kes `#18` yang paling kerap menjadi gergasi;
- `edu/1728-kertas-2`;
- empat kertas objektif paling terjejas dalam audit;
- Perlis graf/watermark;
- satu unit objektif dan satu subjektif normal sebagai kawalan.

Untuk setiap unit, jawab **ya/tidak dengan bukti crop**:

- soalan bermula pada tempat betul;
- soalan tamat sebelum soalan seterusnya;
- semua halaman dan ruang jawapan ada;
- rajah/graf/pecahan boleh dibaca;
- watermark/promo dibuang;
- header/footer kekal;
- tiada halaman berulang;
- tiada halaman terbalik;
- skema sepadan dengan soalan.

### U7.3 Tiada pemanggilan model atau kerja berlebihan

Semak log dan proses:

- tiada panggilan API/model baharu;
- tiada larian semula seluruh OCR/Paddle;
- maksimum 4 proses serentak untuk kerja yang diluluskan;
- `OMP_THREAD_LIMIT=1` untuk Tesseract;
- hanya unit delta diproses semula.

### U7.4 Input asal dan repo

```bash
sha256sum -c "$UJI/baseline.sha256"
git -C "$REPO" status --short
find "$SMARTBANK_ROOT" -type d -name __pycache__ -newer "$UJI/konfigurasi.txt" -print
```

Jika cache sedia ada sebelum ujian, jangan padam; hanya pastikan ujian tidak mencipta cache baharu. Jangan push data besar, `.venv-ocr`, corpus, imej bank, `node_modules`, `.next` atau output kerja.

---

## 12. Susunan pelaksanaan dan syarat berhenti

Jalankan mengikut susunan:

```text
Persediaan → U0 → U1 → U2 → U3 → U4 → U5 → U6 → U7 → Laporan
```

Berhenti serta-merta jika:

- checksum input produk berubah semasa dry-run;
- output diarahkan ke `bank/` atau `corpus/`;
- model/API mula dipanggil;
- unit hilang tanpa penjelasan;
- kunci objektif berisiko salah peta selepas nombor berubah;
- pasangan skema Set 2 jatuh kepada Set 1;
- kandungan visual hilang walaupun metrik lulus;
- keputusan `#14` diambil tanpa jawapan Hayqal.

Kegagalan satu modul tidak boleh “dibaiki” dengan melonggarkan ujian lain. Catat dan pulangkan kepada pembangun.

---

## 13. Format laporan wajib AI penguji

Tulis laporan ke `$UJI/LAPORAN-UJIAN.md` dengan format berikut:

```markdown
# Laporan ujian SmartBank

- Tarikh:
- Commit repo:
- ROOT:
- Folder bukti:
- Kod yang diuji (diff/commit):
- Panggilan model: 0 / lain (bukti)

## Ringkasan

| Peringkat | Keputusan | Bilangan diperiksa | Bukti utama |
|---|---|---:|---|
| U0 sintaks/config | | | |
| U1 sempadan | | | |
| U2 L2/imej | | | |
| U3 putaran | | | |
| U4 pendua/imej panjang | | | |
| U5 overlay L4 | | | |
| U6 eksport/skema | | | |
| U7 integrasi | | | |

## Bilangan sebelum/selepas

| Metrik | Sebelum | Selepas | Penjelasan |
|---|---:|---:|---|
| Unit produk | | | |
| Objektif | | | |
| Subjektif | | | |
| lulus_imej | | | |
| lulus_html | | | |
| semak_manusia | | | |
| Imej gagal dibuka | | | |
| Skema tiada/gagal | | | |

## Kegagalan dan baki sumber

| ID/kertas | Punca | Bukti | Tindakan dicadang |
|---|---|---|---|

## Keputusan yang masih memerlukan Hayqal

- `2025 Selangor Matematik K1#14`: HTML standalone atau laluan imej selepas sempadan baharu?
- Pengetagan bab unit delta: pengetag sedia ada hanya pada delta atau cara lain?

## Perintah dan artifak

Senaraikan perintah sebenar, RC, log, CSV diff dan laluan imej kontak.

## Kesimpulan

LULUS / GAGAL / BLOCKED — dengan sebab yang boleh disemak.
```

Laporan tidak lengkap jika hanya berkata “semua lulus”. Sertakan sekurang-kurangnya satu output bukti bagi setiap peringkat dan semua kegagalan yang ditemui.

## 14. Yang sengaja tidak diuji

- Web UI dan perubahan React/Next.js.
- Reka bentuk semula pangkalan data atau pipeline baharu.
- Larian semula seluruh corpus/model.
- Pemulihan imej yang memang kabur pada sumber melebihi apa yang filter deterministik mampu buat.
- Push ke GitHub atau promosi staging ke produk.

Promosi output staging ke `bank/` hanya selepas Hayqal menyemak laporan dan memberi kebenaran berasingan.
