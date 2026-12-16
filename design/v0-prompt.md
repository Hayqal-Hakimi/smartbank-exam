# Prompt v0 — SmartBank Study (FRONTEND SAHAJA)

> Guna: tampal seluruh blok di bawah ke v0 sebagai SATU prompt lengkap (jangan prompt kecil berulang).
> Tujuan: bentuk awal UI sahaja. Tiada logik sistem.

---

Bina **frontend mockup sahaja** untuk "SmartBank Study" — web bank soalan SPM Matematik (Tingkatan 4 & 5) di Malaysia. Pengguna: pelajar SPM, majoriti buka dari telefon.

## Peraturan keras (jangan langgar)

1. **Tiada logik sistem.** Jangan bina: pangkalan data, API route, server action, auth sebenar, bayaran, kuota, had kadar, muat naik fail, cron, Telegram, OCR, carian pelayan, penjanaan PDF sebenar.
2. Semua data dari **satu fail `lib/mock-data.ts`** — array statik. Tiada `fetch`, tiada sambungan luar.
3. Butang yang memerlukan backend mesti **kelihatan** tetapi `disabled` dengan tooltip kecil "demo sahaja", ATAU tunjuk toast "demo sahaja". Jangan reka endpoint.
4. **Jangan tambah ciri yang tidak disenaraikan** (tiada chatbot AI, tiada forum, tiada gamification, tiada ranking, tiada dark mode toggle).
5. Semua teks UI dalam **Bahasa Melayu**. Nombor dan unit ikut Malaysia (RM, markah).
6. Mobile-first. Sasaran lebar 360–430px; desktop hanya versi lebih lebar, bukan reka bentuk berasingan.

## Stack

Next.js App Router + TypeScript + Tailwind + shadcn/ui. Semua komponen client-side. Tiada `middleware.ts`, tiada `.env`.

## Token reka bentuk (wajib guna, jangan tabur hex)

Definisi dalam `app/globals.css` sebagai CSS variables dan dipetakan ke `tailwind.config`:

```
--bg, --surface, --surface-2, --text, --muted, --border,
--primary, --primary-fg, --accent, --ok, --warn, --danger,
--radius (12px), --space-unit (4px)
```

Jarak guna skala 4/8/12/16/24/32. Saiz fon: 12/14/16/20/24/32. Sasaran sentuh minimum 44px. Kontras teks minimum 4.5:1 — sahkan pada butang dan badge.

## Navigasi

Bar bawah, **dua tab sahaja**: `Soalan Pantas` dan `Set Soalan`. Ikon + label. Tab aktif jelas. Tambah butang kecil `Akaun` di penjuru atas kanan header (bukan tab ketiga).

## Data contoh (`lib/mock-data.ts`)

- `CHAPTERS`: 18 bab, kod **T4-B1…T4-B10** dan **T5-B1…T5-B8**, setiap satu ada `kod`, `nama`, `tingkatan`.
- `QUESTIONS`: 20 item. Medan: `id`, `kertas` (cth "Matematik K1 2021 Melaka"), `jenis` (`objektif` | `subjektif`), `babUtama`, `babSampingan` (array, boleh kosong), `markah` (nombor atau null untuk objektif), `halaman`, `jawapan` (`ada_skema` | `cadangan_sahaja` | `tiada`), `keyakinan` (0–1, tidak dipaparkan sebagai nombor mentah — lihat di bawah).
- Imej soalan: **kotak placeholder kelabu** dengan nisbah 3:4 dan label "imej soalan". Jangan jana imej sebenar.

## Skrin 1 — Soalan Pantas

Tujuan: pelajar pilih bab → nampak soalan → buka satu.

- Pencari bab: senarai boleh lipat, dua kumpulan `Tingkatan 4` dan `Tingkatan 5`. Setiap baris: kod + nama bab + bilangan soalan.
- Penapis ringkas: `Semua` · `Objektif` · `Subjektif`. Penapis `Tahun` dan `Negeri` ada tetapi **berkunci** (ikon kunci) dengan teks "RM10 sahaja".
- Senarai kad soalan. Setiap kad mesti tunjuk: thumbnail placeholder, `kertas`, chip kod bab utama, `markah` ("5 markah") atau "Objektif", dan **badge jenis jawapan** (lihat bahagian Badge).
- Kad mesti boleh dibuka (klik) → Skrin 3.

## Skrin 2 — Set Soalan

Tujuan: bina satu set daripada 1–6 bab.

- Langkah 1: pilih **1 hingga 6** bab (checkbox). Jika pelajar pilih lebih 6, halang dan tunjuk mesej "Maksimum 6 bab".
- Langkah 2: pilih **jenis set**, tiga kad pilihan:
  1. `Subjektif` — 100 markah
  2. `Campur` — 100 markah, objektif maksimum 20
  3. `Objektif` — 40 soalan
- Langkah 3: **semak soalan** — senarai unit yang akan masuk set, satu per satu, sebagai **imej crop penuh** (nisbah 3:4, penuh lebar kad) dengan kod bab, jenis, markah dan badge jawapan. Setiap unit ada tindakan `Buang` dan `Tukar soalan`. Header senarai: "12 unit · 100 markah". Di bawah senarai: bahagian "2 unit tiada skema".
- Butang `Jana PDF` **hanya wujud di hujung langkah 3** (selepas pelajar semak soalan), disabled, nota "demo sahaja". Ia **tidak** muncul pada langkah 1, langkah 2, atau kad pratonton ringkas. Butang kedua: `Simpan set` (berkunci untuk pelan Percuma, teks "RM10 sahaja").

## Skrin 3 — Butiran soalan (sheet/halaman)

- Imej soalan (placeholder), `kertas`, `halaman`, chip `bab utama`, chip `bab sampingan`, `markah`.
- **Badge jenis jawapan** besar + penjelasan satu baris.
- Butang `Cadangan Jawapan` **hanya muncul** jika `jawapan = ada_skema` atau `cadangan_sahaja`. Jika `jawapan = tiada`, butang **tidak muncul langsung**.
- Jika `jawapan = tiada`, papar **nota** tepat seperti ini:
  - punca kertas tiada skema: "Kertas sumber ini tiada skema jawapan. Soalan masih boleh dipraktikkan; markah ikut kertas soalan."
  - punca skema belum dijumpai: "Skema untuk soalan ini belum dijumpai. Kami sedang cari; soalan masih boleh dipraktikkan."
  Beri mock data dua-dua punca supaya kedua-dua ayat kelihatan.
- Jika `jawapan = cadangan_sahaja`, papar nota: "Fail ini cadangan jawapan, bukan peraturan pemarkahan rasmi."
- Jangan papar nombor `keyakinan` kepada pelajar. Jika `keyakinan < 0.5`, papar chip halus "tag perlu semakan" (warna neutral, bukan merah).

## Badge tiga jenis jawapan (guna konsisten di semua skrin)

| Nilai | Label | Warna |
|---|---|---|
| `ada_skema` | `Ada skema` | hijau (`--ok`) |
| `cadangan_sahaja` | `Cadangan jawapan sahaja` | kuning (`--warn`) |
| `tiada` | `Tiada skema` | kelabu (`--muted`) |

## Skrin 4 — Akaun & pelan

- Butang `Masuk dengan Google` — visual sahaja, `disabled`, nota "demo sahaja".
- Tiga kad pelan, tunjuk had sebagai teks:
  - `Percuma` — 5 set + 3 PDF / 4 hari (tetingkap bergerak)
  - `RM5` — 10 set/hari + PDF 30/hari
  - `RM10` — 30 set/hari + PDF 60/hari + tapis tahun + tapis negeri + simpan set
- Kaunter penggunaan contoh: "Set hari ini 2/5", "PDF 1/3" dengan bar halus. **Statik**, tiada kiraan sebenar.
- Bahagian "Langgan" tunjuk arahan bayaran manual: QR placeholder + medan `ID transaksi` (tiada submit sebenar).

## Kualiti yang saya nilaikan

1. Boleh dibaca pada 375px tanpa scroll mendatar.
2. Setiap butang ada keadaan jelas: biasa, hover, fokus, disabled.
3. Tiada teks palsu berulang "Lorem ipsum"; guna kandungan Matematik SPM sebenar (contoh: "Persamaan kuadratik", "Graf fungsi", "Nisbah dan kadaran").
4. Kad soalan nampak sama tinggi bila `markah` tiada (objektif) — jangan rosak susun atur.
5. Jika saya tukar satu warna dalam `--primary`, seluruh app patut ikut berubah. Buktikan dengan token, bukan kelas warna bertaburan.

## Jangan buat

Pangkalan data · auth sebenar · bayaran sebenar · kiraan kuota sebenar · muat naik/muat turun fail · carian pelayan · penjanaan PDF · paparan nombor keyakinan · simulasi OCR · apa-apa `fetch` ke luar.

---

# Bahagian 2 — Larangan "AI slop" (tampal bersama prompt di atas)

Ini alat untuk pelajar, bukan laman pendaratan SaaS. Rupa mesti macam alat utiliti yang dibuat orang, bukan templat.

## Dilarang sepenuhnya

1. **Gradien, glow, glassmorphism, blur latar.** Warna rata. Pemisah = border 1px, bukan bayang.
2. **Bayang berlapis.** Satu lapisan halus sahaja, atau tiada.
3. **Emoji sebagai ikon**, ikon 3D, atau ikon warna-warni. Satu set ikon garis (lucide), 20px, stroke sama, warna `--muted` atau `--primary`.
4. **Ayat pemasaran**: "Elevate", "Seamless", "Unlock", "Supercharge", "Dive into", "Discover", "Take your learning to the next level", "AI-powered", "Smart". Copy mesti fakta: "5 markah", "T5-B2 Graf fungsi", "PDF 1/3".
5. **Hero besar dengan tagline** di dalam app ini. Skrin pertama terus tunjuk senarai bab.
6. **Kad statistik dashboard** (4 kotak berwarna dengan nombor besar) — pelajar tak perlukan.
7. **Tiga kad harga berwarna ala SaaS.** Pelan = senarai baris dengan tanda semak, satu kad sahaja diserlahkan dengan border `--primary`.
8. **Pelangi badge.** Hanya tiga warna status dibenarkan: `--ok`, `--warn`, `--muted`.
9. **Animasi lebih 160ms**, bounce, parallax, "reveal on scroll", animasi ikon.
10. **Nilai ajaib**: radius mesti 12px (kad) dan 8px (input/butang) sahaja. Jarak mesti skala 4. Tiada 13px/17px/22px/7px.

## Wajib

11. Satu warna aksen sahaja. Butang utama = `--primary`; butang sekunder = garis `--border` dengan teks `--text`; tiada butang warna ketiga.
12. Satu keluarga fon (Inter/Geist). Maksimum **tiga saiz** dalam satu skrin. Tiada uppercase berlebih, tiada letter-spacing hiasan.
13. Setiap keadaan butang jelas: biasa, hover, fokus (cincin 2px), disabled (opacity 0.5 + kursor bukan-klik).
14. Kad dalam satu senarai mesti **seragam tinggi dan lebarnya**; jangan campur saiz.
15. Rangka imej placeholder mesti nampak sengaja: border putus-putus `--border`, latar `--surface-2`, label kecil "imej soalan".
16. Nombor dan unit Malaysia: "5 markah" (bukan "5 Marks"), "13/12/2026", "RM10".
17. Teks kelabu hanya guna `--muted`; pastikan ia lulus kontras 4.5:1 pada `--surface`. Jangan guna kelabu cerah untuk maklumat penting (kertas, bab, markah).
18. Hierarki jelas: satu tajuk skrin, satu baris keterangan, kemudian senarai. Jangan ulang tajuk yang sama dua kali dalam satu skrin.
19. Jarak antara blok 16px, dalam kad 12px, tepi skrin 16px. Konsisten sepanjang app.
20. Nampak macam alat: padat, boleh dibaca sekali pandang, tiada ruang kosong besar yang dipenuhi hiasan.

## Ujian kendiri sebelum pulangkan hasil

Jawab tiga soalan ini dalam mesej akhir, jujur:
- Adakah mana-mana skrin boleh ditukar ganti dengan 100 templat SaaS lain tanpa berubah? Kalau ya, buang elemen yang menyebabkannya.
- Senaraikan setiap warna yang digunakan. Jika lebih daripada 1 aksen + 3 status + neutral, buang yang lebih.
- Adakah mana-mana ayat berbunyi seperti iklan? Tukar jadi fakta.

---

# Bahagian 3 — Pembetulan wajib (v0 melanggar dua perkara)

## 1. Senarai bab bukan dropdown

Buang `<select>` / dropdown "Bab — Semua bab". Ganti dengan **senarai boleh lipat (accordion)** dua kumpulan:

```
Tingkatan 4  (10)
  T4-B1  Fungsi dan Persamaan Kuadratik      12 soalan
  T4-B2  Asas Nombor                        8 soalan
  ... (semua 10, sentiasa kelihatan bila dibuka)

Tingkatan 5  (8)
  T5-B1  Ubahan                              6 soalan
  ... (semua 8)
```

Kod bab mesti kelihatan. Baris boleh ditekan, tinggi minimum 44px, keadaan terpilih jelas (border `--primary` + tanda semak). Mesti ada pilihan "Semua bab" sebagai baris pertama.

## 2. Jangan papar teks soalan

- Buang **semua** teks soalan/stem daripada kad dan halaman butiran. Yang tinggal pada kad: imej placeholder, `kertas`, chip kod bab, `markah`, badge jawapan.
- Padam medan `stem` / `soalan` / `teks` daripada `lib/mock-data.ts`. Jangan tinggalkan medan yang tidak dipaparkan.
- Imej placeholder mesti **mengisi penuh** kawasan imej kad (nisbah 3:4), bukan kotak kecil di kiri dengan teks di kanan. Susun atur kad: imej di atas penuh lebar, maklumat di bawah.
- Jika tiada imej sebenar, jangan ganti dengan teks. Placeholder kekal placeholder, dengan label kecil "imej soalan".

Nota: ini bukan pilihan gaya. Produk ini menjual **tag dan carian**, bukan salinan semula kertas soalan.

---

# Bahagian 4 — Pembetulan penuh + skrin yang belum ada

Semua di bawah wajib. Jangan tanya, buat.

## A. Pembetulan (flow dua tab belum lengkap)

1. **Soalan Pantas: accordion tertutup secara lalai.** Skrin mesti dibuka dengan senarai soalan, bukan senarai bab. Header ringkas: tajuk "Soalan Pantas", satu baris keterangan, kemudian baris penapis, kemudian senarai soalan.
2. **Penapis jangan tertutup bar bawah.** Susunan penapis: baris 1 = chip jenis (Semua / Objektif / Subjektif), baris 2 = dua butang berkunci Tahun dan Negeri dengan ikon kunci + teks "RM10". Beri `pb-24` pada kandungan supaya bar bawah tidak menutup apa-apa.
3. **Set Soalan: susunan semula.** Jenis set dahulu (3 kad ringkas), kemudian senarai bab yang **dilipat** dengan ringkasan "0/6 bab dipilih", kemudian pratonton. Tambah indikator "Langkah 1 · 2 · 3" yang menandakan langkah semasa.
4. **Sasaran tekan.** Seluruh baris bab/checkbox boleh ditekan, tinggi minimum 44px, `<input>` dibalut `<label>` penuh. Jangan biarkan radio 16px bersendirian.
5. **Akaun: setiap kad pelan mesti ada butang.** "Percuma" = label "Pelan semasa" (bukan butang). RM5 dan RM10 = butang `Pilih RM5` / `Pilih RM10`, disabled, nota "demo sahaja".
6. **Butiran soalan: label butang ikut jenis jawapan.** `ada_skema` → "Lihat skema jawapan". `cadangan_sahaja` → "Lihat cadangan jawapan". `tiada` → butang tiada langsung.
7. **Butiran soalan: had tinggi imej.** Imej maksimum 45% tinggi skrin (`max-h-[45vh]`, `object-contain`). Badge dan butang mesti kelihatan tanpa scroll.
8. **Baris kosong jangan dipapar.** `babSampingan` kosong → buang baris itu sepenuhnya, jangan tulis "Tiada".
9. **Chip kod bab jangan pecah baris.** `whitespace-nowrap` pada chip; `T4-B1` mesti satu baris.

## B. Skrin dan keadaan yang belum ada (wajib dibina)

10. **Sheet skema jawapan.** Bila "Lihat skema jawapan" ditekan → bottom sheet 80% tinggi: tajuk kertas, badge jawapan, imej placeholder 2 halaman (nisbah A4), nota kecil "demo sahaja", butang tutup. Tiada muat turun.
11. **Semak soalan (Langkah 3) = skrin imej, bukan pratonton ringkas.** Senarai 8–10 unit demo; setiap unit satu kad dengan **imej crop penuh** (nisbah 3:4, penuh lebar kad), kod bab, jenis, markah, badge `Tiada skema` bila berkaitan, dan tindakan `Buang` + `Tukar soalan`. Header senarai: "12 unit · 100 markah". Bahagian berasingan di bawah: "2 unit tiada skema".
    **`Jana PDF` diletak di HUJUNG senarai semakan ini** — bukan pada Langkah 1, bukan pada Langkah 2, bukan pada kad pratonton ringkas. Sebelum senarai disemak, butang `Jana PDF` tidak wujud. Selepas senarai: `Jana PDF` (disabled, "demo sahaja") + `Simpan set` (RM10).
12. **Keadaan kosong.** Bila penapis menghasilkan 0 soalan: "Tiada soalan untuk penapis ini. Cuba jenis lain atau pilih bab berbeza." + butang `Tetapkan semula penapis`.
13. **Keadaan memuat.** Rangka skeleton 3 kad (border putus-putus, tiada animasi lebih 160ms). Papar 800ms contoh, kemudian senarai.
14. **Navigasi soalan.** Di halaman butiran: butang `Sebelumnya` dan `Seterusnya` (ikut senarai yang ditapis), tunjuk juga "3 / 20".
15. **"Set saya" dalam Akaun.** Senarai 2 set demo: nama set, tarikh, jumlah markah, butang `Buka` (disabled).
16. **Keadaan pelan.** Dalam header Akaun tunjuk "Pelan: Percuma" dan kaunter "Set hari ini 2/5 · PDF 1/3". Bila tekan pelan berbayar, tunjuk toast "demo sahaja".

## C. Data contoh yang lebih realistik

17. Edarkan 20 soalan kepada **6 bab sahaja** (contoh T4-B1, T4-B3, T4-B7, T5-B2, T5-B6, T5-B8) supaya senarai nampak realistik.
18. Bab yang tiada soalan mesti **kelihatan** dalam senarai dengan "0 soalan", dan dalam Set Soalan baris itu **disabled** (tidak boleh dipilih).
19. Kekalkan tiga nilai `jawapan`; pastikan sekurang-kurangnya 2 soalan `tiada` (satu punca `kertas`, satu punca `carian`) dan 2 `cadangan_sahaja`.

## D. Jangan langgar

20. Tiada `<select>` di mana-mana. Tiada teks soalan (medan `ringkasan`/`stem` tidak wujud dalam data). Tiada `fetch`. Tiada gradien, tiada `shadow-*`, tiada emoji ikon, tiada ayat iklan. Satu aksen warna sahaja.

## E. Ujian yang saya akan jalankan

21. Buka pada 375px: tiada scroll mendatar, tiada kandungan tertutup bar bawah, setiap butang boleh ditekan.
22. Senarai soalan kelihatan **tanpa perlu buka apa-apa** pada skrin pertama.
23. Tukar `--primary` → semua elemen aksen berubah.
24. Jawab dalam mesej akhir: senarai skrin yang dibina, senarai keadaan yang dibina (kosong/memuat/disabled), dan satu perkara yang awak tak pasti.
