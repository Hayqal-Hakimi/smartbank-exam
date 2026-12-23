# Seni Bina Aplikasi — SmartBank Study

Tarikh: 22 Disember 2026

## 1. Gambaran Keseluruhan Timbunan Teknologi

- **Kerangka Web:** Next.js 16.4.6 (App Router, React 19, TypeScript)
- **Penggayaan:** Tailwind CSS v4 (`app/globals.css`) + komponen asas shadcn / Base UI
- **Pangkalan Data:** Neon PostgreSQL 18 (`aws-ap-southeast-1`) + Prisma ORM
- **Pengesahan:** NextAuth.js v5 (`next-auth@beta`) + `@auth/prisma-adapter` (Google OAuth)
- **Storan Media:** Cloudflare R2 peribadi (`smartbank-study`); akses melalui proksi aplikasi `/api/imej/[id]` → URL R2 bertandatangan pendek (SigV4, 120 saat) atau proksi `stream=1` untuk PDF pelayar
- **Penjanaan PDF:** `pdf-lib` dalam pelayar; imej diambil melalui proksi aplikasi (same-origin, sesi log masuk)
- **Validasi:** `zod` pada sempadan API

## 2. Pengasingan Skema Pangkalan Data

Neon Postgres mengandungi jadual rujukan **`public.unit`** (5,555 baris salinan CSV bank, termasuk 1,060 baris `semak_manusia`). Untuk memastikan jadual rujukan tidak terjejas oleh migrasi aplikasi:
- Semua jadual aplikasi diletakkan dalam skema Postgres berasingan iaitu **`app`** (`?schema=app` pada `DATABASE_URL`).
- Skrip `prisma/seed.ts` membaca secara terus daripada `public.unit WHERE status IN ('ok', 'ada_skema')` (atau CSV bank jika diperlukan), menormalkan metadata (`tahun`, `negeri`, `nomborSoalan`, `sumber`, `jawapanStatus`), dan membuat upsert **4,495 unit siap** ke dalam `app.questions`.

```
+-------------------------------------------------------------+
| Neon PostgreSQL (smart-bank)                                |
|                                                             |
|  [public schema - BACA SAHAJA]                              |
|    └── unit (5,555 baris rujukan)                           |
|          │                                                  |
|          ▼ (prisma/seed.ts: status IN ('ok','ada_skema'))   |
|  [app schema - Prisma Managed]                              |
|    ├── questions (4,495 unit siap + indeks)                 |
|    ├── users, accounts, sessions, verification_tokens       |
|    ├── user_devices (cap peranti + log IP)                  |
|    ├── usage_events (ledger kuota SET & PDF)                |
|    ├── generated_sets + generated_set_items                 |
|    ├── saved_sets (RM10)                                    |
|    ├── payment_submissions (DuitNow/TNG manual)             |
|    └── keyword_candidates (kata kunci baharu)               |
+-------------------------------------------------------------+
```

## 3. Struktur Direktori & Tanggungjawab Modul

```
repo/
├── auth.ts                        # Konfigurasi NextAuth v5 (Google + PrismaAdapter)
├── prisma/
│   ├── schema.prisma              # Skema aplikasi (schema=app)
│   ├── migrations/                # Migrasi SQL Prisma
│   └── seed.ts                    # Seed 4,495 unit siap dari public.unit
├── lib/
│   ├── config.ts                  # Satu sumber kebenaran env, had kuota, harga, cap peranti
│   ├── prisma.ts                  # Singleton PrismaClient
│   ├── chapters.ts                # 19 kod bab (T1-T3, T4-B1..B10, T5-B1..B8) + metadata
│   ├── kamus.ts                   # Kamus carian kata kunci bab (dari kamus/petunjuk-math.yaml)
│   ├── r2.ts                      # URL proksi imej + pre-sign SigV4 R2 (URL-encode selamat untuk '#' & ruang)
│   ├── quota.ts                   # Pengiraan kuota atomik tetingkap bergerak & cap peranti
│   ├── set-generator.ts           # Algoritma bina set (Pantas & Set 100 markah / 40 obj / campur)
│   ├── pdf-browser.ts             # Penjana 2 fail PDF (Soalan + Skema) dalam pelayar via pdf-lib
│   ├── sets.ts                    # Jenis & helper URL/parameter kongsi
│   └── utils.ts                   # cn() helper
├── app/
│   ├── api/
│   │   ├── auth/[...nextauth]/route.ts
│   │   ├── chapters/route.ts      # GET kiraan unit siap per 19 bab + tahun/negeri tersedia
│   │   ├── sets/generate/route.ts # POST jana & simpan GeneratedSet + tolak kuota set
│   │   ├── sets/[id]/route.ts     # GET butiran set dijana
│   │   ├── sets/[id]/pdf/route.ts # POST sahkan & tolak kuota PDF
│   │   ├── saved-sets/route.ts    # GET/POST simpan set (RM10 sahaja)
│   │   ├── saved-sets/[id]/route.ts # DELETE set tersimpan
│   │   ├── payments/route.ts      # GET/POST hantar ID transaksi bayaran manual
│   │   ├── admin/payments/route.ts      # GET senarai bayaran PENDING (admin sahaja)
│   │   ├── admin/payments/[id]/route.ts # POST lulus/tolak bayaran (admin sahaja)
│   │   ├── devices/route.ts       # GET/DELETE senarai peranti aktif
│   │   ├── account/route.ts       # GET profil, pelan semasa, baki kuota, set tersimpan
│   │   └── keywords/candidate/route.ts  # POST rekod kata kunci baharu luar kamus
│   ├── page.tsx                   # Tab 1 Skrin 1: Soalan Pantas
│   ├── pantas/page.tsx            # Tab 1 Skrin 2: Senarai soalan dijana + Jana PDF
│   ├── set/page.tsx               # Tab 2 Skrin 1: Bina Set Soalan
│   ├── set/hasil/page.tsx         # Tab 2 Skrin 2: Hasil Set + Jana PDF + Simpan Set
│   ├── soalan/[id]/page.tsx       # Paparan soalan penuh (imej R2 + AnswerSheet)
│   ├── akaun/page.tsx             # Google Sign-In, meter kuota, pelan, bayaran QR, peranti, set saya
│   └── admin/page.tsx             # Panel semakan bayaran manual (admin sahaja)
└── components/                    # Komponen UI (AppShell, ChapterAccordion, JenisPicker, dll.)
```

## 4. Keselamatan & Sempadan Kepercayaan

1. **Pelayan sebagai Punca Kebenaran Kuota:** Semua semakan had set/PDF, had pelan (`RM5`/`RM10`), dan semakan simpan set berlaku di pelayan sebelum data dipulangkan atau PDF dibenarkan.
2. **Tiada Kebocoran Rahsia ke Klien:** Tiada kredensial R2 atau URL awam dihantar ke klien. `DATABASE_URL`, `AUTH_SECRET`, `AUTH_GOOGLE_SECRET`, `ADMIN_EMAILS`, dan `R2_*` kekal di pelayan sahaja; imej diakses melalui proksi dengan sesi.
3. **Next.js 16 Konvensyen:** Parameter dinamik (`params`, `searchParams`) dan `cookies()`/`headers()` diakses secara tak segerak (`await`). Jika menggunakan middleware sempadan laluan, guna konvensyen `proxy.ts` Next.js 16 (atau pengesahan terus di dalam setiap Route Handler & Server Component seperti disyorkan panduan keselamatan Next.js 16).
4. **Rujukan Imej R2:** Setiap segmen laluan dalam `imejKey`/`skemaKey` di-encode menggunakan `encodeURIComponent` semasa membina URL bertandatangan supaya `#` bertukar menjadi `%23` dan ruang menjadi `%20`.
