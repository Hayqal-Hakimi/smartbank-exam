# Reka Bentuk Sistem — SmartBank Study (MVP)

Tarikh: 22 Disember 2026  
Status: Reka bentuk asas pelaksanaan MVP

## 1. Ringkasan Produk & Skop MVP

**SmartBank Study** ialah aplikasi web Matematik SPM (Tingkatan 4 & 5) berasaskan bank soalan sebenar (kertas percubaan dan latihan SPM). Pengguna memilih bab dan jenis soalan melalui aliran dua langkah, melihat soalan dalam bentuk **crop imej asal** dari Cloudflare R2, menyemak jawapan/skema di sebalik butang, dan menjana dua fail PDF berasingan (Soalan & Skema) dalam pelayar.

### Keputusan Terkunci yang Dipatuhi
- **Subjek & Silibus:** Matematik SPM sahaja; **19 kod bab** (`T4-B1`–`T4-B10`, `T5-B1`–`T5-B8`, dan `T1-T3` sebagai satu bakul asas menengah rendah mengikut keputusan `smartbank-topik-19-kod-dominan.md` 14 Dis 2026).
- **Percanggahan yang Dikesan & Penyelesaian:** Prototaip v0 (`lib/mock-data.ts`) masih menyenaraikan 18 bab tanpa `T1-T3`, sedangkan data sebenar Neon (`unit`) mempunyai **1,411 unit siap** di bawah `T1-T3` dan keputusan `brainQ/decisions/smartbank-topik-19-kod-dominan.md` menggantikan senarai 18 bab kepada 19 kod. Pelaksanaan MVP mengguna pakai **19 kod** supaya keseluruhan 4,495 unit siap boleh dicapai pelajar.
- **Unit Siap Sahaja:** Hanya unit berstatus `ok` (3,228 objektif) dan `ada_skema` (1,267 subjektif) = **4,495 unit** dipaparkan. Unit `semak_manusia` (1,060) disimpan dalam jadual rujukan `public.unit` dan tidak dipaparkan.
- **Paparan Imej Sahaja:** Tiada teks OCR soalan dipaparkan pada kad atau halaman butiran. Imej soalan dan skema subjektif dimuat melalui laluan aplikasi `/api/imej/[id]` (log masuk wajib; `setId` disemak milik pengguna) yang mengalihkan ke URL R2 bertandatangan pendek; bucket R2 kekal peribadi. Overlay watermark dan sekatan drag/menu konteks dipaparkan pada skrin (bukan perlindungan mutlak). Objektif memaparkan huruf jawapan sahaja (`A`–`D`).
- **Tiada AI dalam Produk:** Carian kata kunci hanya memadankan **kamus bab** (dari `alat/kamus-math.yaml` & `alat/petunjuk-math.yaml`). Kata kunci yang tidak dikenali direkodkan sebagai calon kata kunci baharu.

## 2. Aliran Pengguna Utama

### 0. Hab Subjek (`/`)
- `/` memaparkan **Pilih subjek** untuk enam subjek teras SPM: Matematik, Bahasa Melayu, Bahasa Inggeris, Sejarah, Pendidikan Islam, Sains.
- Hanya **Matematik** tersedia sekarang (`Buka ›` → `/matematik`, dengan kiraan bab dan soalan aktif); lima subjek lain dipaparkan sebagai `Akan datang`.

### A. Tab 1 — Soalan Pantas (`/matematik` → `/pantas`)
1. **Skrin 1 (`/matematik`):**
   - **Carian kata kunci kamus:** Taip istilah (cth. `matriks`, `parabola`, `pythagoras`) → cadangkan dan tandakan kod bab sepadan (`T5-B2`, `T4-B1`, `T1-T3`). Istilah tidak dikenali direkodkan ke jadual `keyword_candidates`.
   - **Accordion Bab (tertutup lalai):** Pilih **2–3 bab** daripada 19 kod (`T1-T3`, `T4-B1..B10`, `T5-B1..B8`), lengkap dengan bilangan unit siap per bab.
   - **Pilih Jenis:** `Campur`, `Objektif`, atau `Subjektif` (dikunci sehingga ≥2 bab dipilih).
   - **Tapis Skema:** Kotak semak `Hanya soalan yang ada skema` + nota penjelasan.
   - **Tapis RM10:** Tapis `Tahun` dan `Negeri` (aktif untuk pelan `RM10`; paparan terkunci untuk pelan lain).
   - **Bar Bawah (`BarLihat`):** Butang `Lihat soalan` + baki kuota semasa (`X set / Y PDF`).
2. **Skrin 2 (`/pantas?id=<setId>`):**
   - Menjana dan menyimpan `GeneratedSet` di pelayan (tolak **1 kuota set** secara atomik), supaya muat semula halaman tidak menggandakan tolakan kuota.
   - Saiz set pantas:
     - `Objektif`: **4 soalan / bab** (2 bab = 8, 3 bab = 12).
     - `Subjektif`: **1–2 soalan / bab** (maksimum 2 per bab).
     - `Campur`: **1 subjektif + 2–3 objektif / bab** (atau seimbang mengikut ketersediaan).
   - Senarai kad soalan + amaran awal jika ada unit `Tiada skema` + butang `Jana PDF` di bar bawah.

### B. Tab 2 — Set Soalan (`/matematik/set` → `/matematik/set/hasil`)
1. **Skrin 1 (`/matematik/set`):**
   - **Accordion Bab:** Pilih **1–6 bab** (tidak dibenarkan pilih semua 19 bab sekaligus).
   - **Pilih Jenis Set:**
     - `Subjektif` — sasaran **100 markah**
     - `Campur` — sasaran **100 markah**, objektif maksimum **20 soalan** (1 markah setiap satu)
     - `Objektif` — sasaran **40 soalan** (40 markah)
   - **Tapis Skema & Tapis RM10** (`Tahun`, `Negeri`).
2. **Skrin 2 (`/matematik/set/hasil?id=<setId>`):**
   - Jika jumlah markah subjektif/campur tidak tepat 100, sistem menambah satu soalan seterusnya dan memaparkan nota di atas senarai: *"Soalan ditambah untuk melengkapkan markah — jumlah X markah"*. Jika korpus bagi pilihan tersebut kurang daripada 100 markah, sistem memulangkan semua unit layak beserta nota jujur jumlah markah tersedia.
   - Menyenaraikan unit `Tiada skema` di bahagian awal (jika ada).
   - Bar bawah: **`Jana PDF`** (semua pelan selagi ada kuota PDF) + **`Simpan set`** (pelan `RM10` sahaja).

### C. Butiran Soalan (`/soalan/[id]`) & Label Jawapan
- Memaparkan imej soalan penuh dari R2 (URL di-encode per segmen, `#` → `%23`).
- Tiga label jawapan konsisten:
  1. `Ada skema` — butang `Lihat skema jawapan` membuka helaian jawapan (objektif: huruf `A`/`B`/`C`/`D`; subjektif: imej crop skema R2).
  2. `Cadangan jawapan sahaja` — butang `Lihat cadangan jawapan` + nota jelas bukan peraturan pemarkahan rasmi.
  3. `Tiada skema` — **tiada butang jawapan dipaparkan**; memaparkan nota dua ayat mengikut `puncaTiada` (`kertas` vs `carian`).
- Penunjuk lencana `Bercampur` dipaparkan jika `kongsi < 0.70` beserta `babSampingan`. Unit bercampur hanya masuk ke hasil carian jika **semua** babnya (`babUtama` + `babSampingan`) ada dalam pilihan bab pelajar.

## 3. Sistem Akaun, Kuota, Peranti & Bayaran

### Akaun & Kawalan Peranti
- **Pengesahan:** NextAuth v5 (Auth.js) dengan **Google Sign-In** dan `@auth/prisma-adapter` (strategi sesi pangkalan data).
- **Cap Peranti:** Setiap pelayar diberi kuki pengecam peranti (`sb_device_id`, `HttpOnly`). Pelayan mengehadkan maksimum **3 peranti aktif** per akaun (`MAX_DEVICES_PER_USER`, boleh dikonfigurasi). Pengguna boleh melihat dan menyahtautkan peranti lama di halaman `/akaun`.
- **Log IP (Rekod Sahaja):** Alamat IP daripada `x-forwarded-for` / `x-real-ip` direkodkan dalam `user_devices` dan `usage_events` untuk jejak audit. **Pelayan dilarang menyekat permintaan berdasarkan IP** kerana sekolah berkongsi satu IP awam.

### Polisi Pelan & Kuota Pelayan
| Pelan | Had Set | Had PDF | Tetingkap Masa | Ciri Tambahan |
|---|---|---|---|---|
| `PERCUMA` | 5 set | 3 PDF | 4 hari tetingkap bergerak (`NOW - 96 jam`) | — |
| `RM5` | 10 set | 30 PDF | 24 jam tetingkap bergerak (`NOW - 24 jam`) | — |
| `RM10` | 30 set | 60 PDF | 24 jam tetingkap bergerak (`NOW - 24 jam`) | Tapis tahun, tapis negeri, simpan set |

- **Pengiraan Atomik Pelayan:** Semakan dan tolakan kuota dilakukan dalam satu transaksi PostgreSQL menggunakan kunci baris pengguna (`SELECT ... FOR UPDATE` pada jadual `users`), mengira baris `usage_events` dalam tetingkap aktif, dan menyisip acara hanya jika baki masih ada. Ini mengelakkan keadaan perlumbaan (*race condition*) jika pengguna klik pantas atau membuka dua tab serentak.
- **Pelan Tamat Tempoh:** Pelan berbayar (`RM5`/`RM10`) mempunyai `planExpiresAt`. Jika sudah melepasi tarikh tamat, pelayan menurunkan tahap efektif secara automatik kepada `PERCUMA`.

### Bayaran Manual (Fasa 1)
1. Di `/akaun`, pengguna memilih pelan sasaran (`RM5` atau `RM10`), melihat arahan/kod QR DuitNow/TNG statik, dan menghantar **ID Transaksi** melalui `POST /api/payments`.
2. Rekod `PaymentSubmission` (`PENDING`) disimpan; `transactionRef` unik menghalang penghantaran semula rujukan sama.
3. Pentadbir (disahkan melalui `ADMIN_EMAILS`) menyemak dan meluluskan/menolak permohonan melalui `/admin` (`POST /api/admin/payments/[id]`), yang mengemas kini `users.plan` dan `users.planExpiresAt` (+30 hari) dalam transaksi atomik.

## 4. Penjanaan PDF dalam Pelayar

- Dijana sepenuhnya di sisi pelayar menggunakan **`pdf-lib`** tanpa beban pelayan.
- Setiap klik `Jana PDF` memanggil `POST /api/sets/[id]/pdf` terlebih dahulu untuk mengesahkan dan menolak kuota PDF (1 unit kuota untuk sepasang fail Soalan + Skema bagi set tersebut).
- **Fail 1 (`SmartBank-Soalan-<setId>.pdf`):**
  - Muka depan A4 mengandungi tajuk set, senarai bab, jumlah markah, dan **amaran awal senarai nombor soalan yang tiada skema** (jika ada).
  - Halaman berikutnya menyusun imej JPEG dari R2 mengikut nisbah aspek asal pada saiz A4 dengan kepala kecil (`Soalan N · Kod Bab · Markah · Sumber`).
- **Fail 2 (`SmartBank-Skema-<setId>.pdf`):**
  - Muka depan ringkas.
  - Soalan objektif disusun sebagai jadual huruf jawapan (`1. B`, `2. C`, ...).
  - Soalan subjektif berskema memaparkan imej crop skema dari R2 pada halaman A4.
