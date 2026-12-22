# Pelan Pelaksanaan Kod — SmartBank Study (MVP)

Tarikh: 22 Disember 2026

## Fasa 1: Persediaan Pangkalan Data & Skema Prisma
- Pasang pakej diperlukan: `prisma@^6`, `@prisma/client@^6`, `next-auth@beta`, `@auth/prisma-adapter`, `zod`, `pdf-lib`, `tsx`.
- Sediakan skema Postgres `app` di Neon tanpa mengubah `public.unit`.
- Tulis `prisma/schema.prisma`, jana migrasi awal (`prisma migrate dev`), dan laksanakan `prisma/seed.ts` untuk menyalin 4,495 unit siap daripada `public.unit` ke `app.questions` (termasuk penguraian `tahun`, `negeri`, `nomborSoalan`, `sumber`, `jawapanStatus`, `paparanKertas`).
- **Gerbang Semakan 1:** `SELECT count(*) FROM app.questions` = `4495`; `SELECT count(*) FROM public.unit` kekal `5555`.

## Fasa 2: Modul Teras Pelayan (`lib/`) & Ujian Unit
- `lib/config.ts`: Pemalar konfigurasi (`R2_BASE_URL`, `PLANS`, `MAX_DEVICES_PER_USER`, `ADMIN_EMAILS`).
- `lib/prisma.ts`: Singleton `PrismaClient`.
- `lib/chapters.ts` & `lib/kamus.ts`: 19 kod bab DSKP + `T1-T3` serta kamus kata kunci dari `alat/kamus-math.yaml` & `alat/petunjuk-math.yaml`.
- `lib/r2.ts`: Fungsi `r2Url(key)` + pengesahan segmen `#` → `%23`.
- `lib/quota.ts`: Ledger kuota pelayan (`getQuotaStatus`, `consumeQuotaOrThrow`, `registerOrCheckDevice`), termasuk fungsi tetingkap masa tulen yang diuji dengan **≥12 kes tepi**.
- `lib/set-generator.ts`: Penjanaan set (`Pantas` & `Set 100 markah / 40 obj / campur`), penapisan `bercampur` (`babUtama` + semua `babSampingan` mesti dalam pilihan), serta penapis `tahun`/`negeri`/`hanyaSkema`.
- `auth.ts`: Konfigurasi NextAuth v5 (Google Provider + PrismaAdapter + callback `session`).
- **Gerbang Semakan 2:** Skrip ujian unit (`pnpm test` / `tsx tests/*.test.ts`) lulus semua kes tepi kuota, penapis bercampur, dan penjanaan set.

## Fasa 3: Laluan API (`/api/**`)
*(Boleh diagih kepada subagent `deepseek-v4.1-flash` secara selari dengan kontrak jelas)*
- `/api/chapters` — Kiraan unit siap per 19 bab + senarai tahun/negeri unik.
- `/api/sets/generate` & `/api/sets/[id]` — Penjanaan set berkuota dan capaian set sedia ada.
- `/api/sets/[id]/pdf` — Semakan & tolakan kuota PDF.
- `/api/saved-sets` & `/api/saved-sets/[id]` — Simpan/buka/padam set (`RM10` sahaja).
- `/api/payments` & `/api/admin/payments/**` — Penghantaran ID transaksi manual + kelulusan admin.
- `/api/account`, `/api/devices`, `/api/keywords/candidate` — Profil/kuota pengguna, urus peranti, log kata kunci baharu.

## Fasa 4: Penjana PDF Pelayar & Integrasi UI
- `lib/pdf-browser.ts`: Jana 2 fail PDF (`Soalan` + `Skema`) dalam pelayar menggunakan `pdf-lib` dengan muka depan amaran `Tiada skema` di awal dokumen.
- Kemas kini `ChapterAccordion`, `ChapterList`, `SetBuilder`, `BarLihat` supaya memaparkan **19 kod bab**, kiraan sebenar dari DB, carian kata kunci kamus, tapis tahun/negeri (RM10), serta baki kuota sebenar pengguna.
- Kemas kini `/pantas`, `/set/hasil`, `/soalan/[id]`, `QuestionCard`, `AnswerSheet` untuk memuat imej sebenar R2, huruf jawapan objektif, imej skema subjektif, dan butang `Jana PDF` / `Simpan set` sebenar.
- Kemas kini `/akaun` untuk Google Sign-In/Out, paparan pelan & meter kuota sebenar, senarai `Set saya`, pengurusan peranti aktif, dan borang bayaran manual TNG/DuitNow; serta bina `/admin` untuk kelulusan bayaran manual.

## Fasa 5: Semakan Akhir & Verifikasi
- Jalankan `npx tsc --noEmit` dan `pnpm build`.
- Uji laluan utama dengan pelayan dev/prod tempatan + DB Neon sebenar (`curl` API, semak HTTP 200 imej R2, semak tiada rahsia dalam `git grep`).
- Kemas kini `sesi-subagent.md` dan tulis `LAPORAN.md`.
