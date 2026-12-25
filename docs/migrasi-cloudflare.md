# Pelan Migrasi Cloudflare — SmartBank Study (MVP)

Tarikh: 22 Disember 2026 · Dikemas kini: 25 Disember 2026 · Status: **DILAKSANA — staging E2E lulus, cutover production LIVE di Cloudflare Workers** (lihat §10)
Sasaran: pindah dari Vercel (https://smartbank-exam.vercel.app) ke Cloudflare Workers tanpa mengubah Neon, R2 atau PDF pelayar.

## 1. Keadaan sekarang (bukti)

- Next.js `16.4.6` (App Router), React 19, TypeScript; Prisma `6.19.3` (`prisma-client-js`); NextAuth `5.0.0-beta.32` + `@auth/prisma-adapter`.
- DB: Neon Postgres 18, region Singapore (`ap-southeast-1`), `DATABASE_URL` ada `schema=app`; 12 jadual skema `app`; `public.unit` rujukan (jangan sentuh).
- Imej: bucket R2 `smartbank-study` peribadi; aplikasi proksikan melalui `/api/imej/[id]` dengan URL bertandatangan pendek (`R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`); tiada Vercel Blob/KV digunakan.
- PDF: dijana dalam pelayar (`lib/pdf-browser.ts`), pelayan hanya menolak kuota di `/api/sets/[id]/pdf`.
- Auth: Google OAuth + Prisma adapter; cookie sesi `__Secure-authjs.session-token` di HTTPS; `app/akaun/actions.ts` guna server action `signIn`/`signOut`.
- Vercel khusus: `vercel.json` (`regions: ["sin1"]`), `@vercel/analytics` dalam `app/layout.tsx`; kedua-duanya bukan kebergantungan teras.
- Tiada `fs`, `child_process` atau Edge runtime khusus dalam `app/`/`lib/`; semua Route Handler guna Node runtime (disokong `nodejs_compat`).

## 2. Pilihan teknologi

**Pilihan disyorkan: `@opennextjs/cloudflare` (OpenNext) + Wrangler + Prisma Neon driver adapter.**

- `@opennextjs/cloudflare` 1.20.x menyokong peer `next >=16.4.1` (repo `16.4.6` layak) dan perlukan Wrangler `>=4.59.2` untuk Next 16.1+.
- Kekalkan Workers (bukan Pages static export) kerana ada Route Handler, server action, auth dan Prisma.
- **Tidak guna** Cloudflare D1/KV/Hyperdrive sekarang: Neon kekal DB, R2 kekal storan imej, tiada binding cache diperlukan kerana semua route dinamik.
- Alternatif ditolak: `@cloudflare/next-on-pages` (Edge runtime, tidak sesuai Prisma/TCP + Next 16); tulis semula API (kos tinggi, tiada faedah).

## 3. Perubahan kod ikut fail

| Fail | Perubahan |
|---|---|
| `package.json` | Tambah `@opennextjs/cloudflare` + `wrangler` (devDependencies); `@prisma/adapter-neon` + `@neondatabase/serverless` (dependencies). Skrip: `cf:build` = `opennextjs-cloudflare build`, `cf:preview`, `cf:deploy`; tambah `postinstall`/`prebuild` = `prisma generate` (sekarang tiada — Vercel jana automatik, CF tidak). |
| `prisma/schema.prisma` | Tambah `previewFeatures = ["driverAdapters"]` jika `prisma generate` 6.19.3 masih memerlukannya; sahkan `binaryTargets` tidak lagi wajib selepas adapter dipakai (jangan buang sehingga ujian lulus). |
| `lib/prisma.ts` | Guna `PrismaNeon` + `new PrismaClient({ adapter })`; kekalkan singleton `globalThis` untuk dev. Guna mod WebSocket (bukan `PrismaNeonHttp`) kerana `lib/quota.ts` guna transaksi interaktif `$transaction(async (tx) => …)` dengan `timeout: 20_000`. Semak API constructor ikut versi adapter yang dipasang (`connectionString` vs `Pool`); di Workers `WebSocket` global sudah ada — `ws` hanya jika perlu. |
| `wrangler.jsonc` (baharu) | `name: "smartbank-study"`, `main: ".open-next/worker.js"`, `compatibility_flags: ["nodejs_compat", "global_fetch_strictly_public"]`, `compatibility_date` semasa, `assets: { directory: ".open-next/assets", binding: "ASSETS" }`, `vars` untuk nilai bukan rahsia. JANA melalui `opennextjs-cloudflare migrate` jika boleh, kemudian buang binding R2 cache/IMAGES yang tidak dipakai. |
| `open-next.config.ts` (baharu) | Konfigurasi lalai OpenNext (tanpa incremental cache). Tambah hanya jika build meminta. |
| `app/layout.tsx` | `@vercel/analytics` tidak berfungsi di Cloudflare → buang atau ganti dengan Cloudflare Web Analytics (pilihan, bukan penghalang). |
| `.gitignore` | Tambah `.open-next/`, `.wrangler/`, `.dev.vars`. |
| `vercel.json` | Kekalkan sehingga cutover selesai untuk rollback; Cloudflare abaikan fail ini. |
| `docs/` | Kemas kini `architecture.md`/`plan-kod.md` selepas cutover (Vercel → Cloudflare). |

## 4. Env & rahsia

| Nama | Jenis di Cloudflare | Nota |
|---|---|---|
| `DATABASE_URL` | Secret (`wrangler secret put`) | Nilai **tanpa petikan**, ada `schema=app`. Sahkan adapter menghormati `schema=app` (ujian `SELECT current_schema()`); jika tidak, guna `search_path`/kualifikasi skema `app`. |
| `AUTH_SECRET` | Secret | Nilai sama atau baharu (sesi lama akan tamat jika tukar). |
| `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` | Secret | Salin dari `~/.config/smartbank/google-oauth.env` tanpa papar. |
| `R2_ACCOUNT_ID`, `R2_BUCKET` | Var | Akaun dan nama bucket R2 (`smartbank-study`). |
| `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | Secret | Kredensial R2 untuk pre-sign URL; jangan dedahkan ke klien atau log. |
| `AUTH_TRUST_HOST` | Var = `true` | Diperlukan di belakang domain Workers/`workers.dev`. |
| `ADMIN_EMAILS` | Var | E-mel admin (Hayqal). |
| `RM10_PDF_LIMIT`, `NEXT_PUBLIC_PAYMENT_HINT` | Var (pilihan) | Ada default dalam `lib/config.ts`; hanya jika override. |

Jangan simpan rahsia dalam `wrangler.jsonc` atau repo. Untuk `wrangler dev` tempatan guna `.dev.vars` (gitignored, chmod 600).

## 5. Auth Google & domain

- Tambah **Authorized redirect URI** baharu di Google Cloud Console:
  - staging: `https://smartbank-study.<subdomain>.workers.dev/api/auth/callback/google`
  - produksi: `https://<domain-baru>/api/auth/callback/google` (jika guna domain kustom)
- Kekalkan URI Vercel sedia ada sementara cutover untuk rollback.
- Tiada perubahan pada NextAuth/Prisma adapter; cookie `__Secure-` kekal kerana HTTPS. Uji `AUTH_TRUST_HOST=true`.
- `workers.dev` menggunakan HTTPS; jangan tetapkan `AUTH_URL` melainkan perlu.

## 6. Langkah deploy staging (Vercel kekal LIVE)

1. Cipta branch Neon (percuma) atau guna DB sama dengan pembersihan ujian; **jangan** ubah `public.unit`.
2. Pasang pakej + ubah `lib/prisma.ts`/`prisma/schema.prisma`; jalankan `prisma generate`, `tsc --noEmit`, 12 ujian `tests/core.test.ts`.
3. `opennextjs-cloudflare migrate` atau tulis `wrangler.jsonc`; set `DATABASE_URL` staging dan env lain (secret via `wrangler secret put`, var dalam `wrangler.jsonc`).
4. `npx opennextjs-cloudflare preview` (tempatan workerd) → betulkan ralat bundle/Prisma.
5. `npx opennextjs-cloudflare deploy` → URL `*.workers.dev` staging; pantau `npx wrangler tail`.
6. Ujian penerimaan (WAJIB lulus sebelum cutover):
   - tanpa login: `/api/sets/generate` 401, `/set` 401/307; `/`, `/akaun`, `/api/chapters` 200.
   - `/api/chapters` pulangkan 19 kod bab + kiraan; `/api/account` authenticated false/true betul.
   - Login Google sebenar di `/akaun` → “Si Eqal · Admin”; DB `accounts/sessions` bertambah; log keluar padam sesi.
   - Jana set `PANTAS` 201 (<1s), `/set/hasil` 200, imej R2 `200 image/jpeg`; kuota set 1/5 → set ke-6 429 `QUOTA_EXCEEDED`.
   - Cap 3 peranti (`sb_device_id`), PDF kuota POST 200, PDF pelayar Chromium hasilkan 2 fail `%PDF-` (saiz ~2.8MB + ~1.0MB).
   - Simpan set RM10 → 403 `PLAN_REQUIRED`; admin USER 403 / ADMIN 200; `/admin` lulus bayaran → pelan RM5 (10 set/30 PDF).
   - Carian kamus `{"term":"matriks"}` 200; tiada ralat dalam `wrangler tail`; bersihkan data ujian.
7. Semak saiz Worker (`wrangler deploy --dry-run`/dashboard): had skrip **3 MB mampat (Free) / 10 MB (Paid)** — lihat Risiko R1.

## 7. Cutover & rollback

- Cutover: arahkan domain (atau umumkan URL `workers.dev`), tambah redirect URI produksi Google, pantau 24 jam, kemudian buang deployment Vercel (kekalkan repo/vercel.json dalam git untuk rollback).
- Rollback (<5 min): arahkan DNS/URL kembali ke `https://smartbank-exam.vercel.app`; tiada migrasi data diperlukan kerana Neon + R2 dikongsi. Jika `AUTH_SECRET` berbeza, sesi pengguna perlu log masuk semula.
- Jangan padam projek Vercel atau branch Neon sehingga staging lulus + 24 jam produksi stabil.

## 8. Risiko & anggaran

| # | Risiko | Kesan | Mitigasi |
|---|---|---|---|
| R1 | Saiz Worker (Next + Prisma WASM) > 3 MB mampat | Deploy gagal di Free; perlu Workers Paid ~$5/bulan | Ukur awal (`wrangler deploy --dry-run`); buang `@vercel/analytics`, pastikan `prisma-client` di-tree-shake; jika perlu, bentangkan kos Paid kepada Hayqal sebelum bayar. |
| R2 | `PrismaNeon` + transaksi interaktif di workerd (WebSocket/timeout) | Jana set/bayar gagal | Uji transaksi `lib/quota.ts` di staging; guna mod WebSocket; kekalkan `maxWait 10s`/`timeout 20s`; semak had CPU/masa Workers. |
| R3 | `schema=app` tidak dihormati adapter | Query `public`/jadual tidak dijumpai | Uji `current_schema()`; jika gagal, set `search_path` atau kualifikasi `app.` dalam schema/adapter. |
| R4 | Perbezaan versi API `PrismaNeon` (objek vs `Pool`) | Ralat jenis/runtime | Semak dokumentasi pakej yang dipasang; kunci versi sama dengan `@prisma/client` 6.19.3. |
| R5 | Kredensial R2 tiada semasa runtime | Imej 503 | Tetapkan `R2_*` sebagai secret/vars Workers; uji imej di `/set/hasil`. |
| R6 | Had Workers Free (100k req/hari; CPU) | 429/1102 bila ramai pelajar | Pantau metrik; Workers Paid $5/bulan jika perlu (kos-sedar, sahkan dengan Hayqal). |
| R7 | Prisma engine tidak dijana semasa build CF | `PrismaClientInitializationError` | Tambah `prisma generate` dalam `postinstall`/`cf:build`; uji di CI/CLI bersih. |

Anggaran kerja: 0.5–1 hari (persediaan + staging), 0.5 hari (ujian penuh + cutover), risiko utama R1/R2. Tiada perubahan pada skema DB, data R2 atau logik kuota.

## 9. Rujukan versi (semak semasa laksana)

- `@opennextjs/cloudflare` 1.20.x: peer `next >=16.4.1`; Next 16.1+ perlukan `wrangler >=4.59.2`; `compatibility_flags: ["nodejs_compat", "global_fetch_strictly_public"]`.
- Prisma: `@prisma/adapter-neon` + `@neondatabase/serverless`; `driverAdapters` preview (Prisma 6.x) dan semakan `PrismaNeon` API.
- NextAuth v5 + Prisma adapter: tiada perubahan kod dijangka; uji cookie/redirect sebenar di staging.

## 10. Status pelaksanaan (25 Dis 2026)

- **Kod:** `lib/prisma.ts` (`PrismaNeon` per-request via `getCloudflareContext().ctx` WeakMap, fallback singleton), `wrangler.jsonc`, `open-next.config.ts`, `app/layout.tsx` (buang `@vercel/analytics`), `.gitignore`, skrip `cf:build`/`cf:preview`/`cf:deploy`. `next.config.mjs` tidak disentuh.
- **Staging:** `https://smartbank-study.kimq.workers.dev` (subdomain akaun `kimq`, asalnya `hayqal-dev`; ditukar 25 Dis via API CF `DELETE` + `PUT /workers/subdomain`, redirect URI Google `kimq` disimpan) di Neon branch `staging`; Worker gzip **2,731.90 KiB** (< had Free 3 MiB; dry-run 8,244.72 KiB mentah). Redirect URI Google staging ditambah; login Google sebenar, log keluar, admin panel lulus.
- **E2E lulus (live staging):** tanpa login → `/api/sets/generate` 401, `/api/saved-sets` 401, `/api/payments` 401, `/api/admin/payments` 403, `/`, `/akaun`, `/api/chapters` (19 kod, 3,977 soalan), `/privasi`, `/terma` 200; user PERCUMA → PANTAS 201×3, ke-4 429 `QUOTA_EXCEEDED`, had peranti 403 `DEVICE_CAP_REACHED`, simpan set 403 `PLAN_REQUIRED`; `/set/hasil` 200; PDF 200; `/api/keywords/candidate` (`matriks` → `recorded:false`, term baharu → `recorded:true`); `/api/imej/[id]` 302 signed + `stream=1` 200; admin approve bayaran PRO 200, approve semula 409, role USER 403; webhook Telegram tanpa/salah secret 401, secret betul 200; `wrangler tail` tiada exception/log error. Data ujian staging dibersihkan.
- **Cutover production:** secret `DATABASE_URL` Worker ditukar kepada Neon production (`schema=app`; disahkan marker staging → `authenticated:false`, `/api/chapters` identik dengan Vercel 19 kod/3,977); webhook Bot A Telegram ditukar ke `https://smartbank-study.kimq.workers.dev/api/telegram/webhook` (`getWebhookInfo`: pending 0, `allowed_updates:["message"]`). Subdomain akaun CF ditukar `hayqal-dev` → `kimq` (25 Dis; redirect URI Google `https://smartbank-study.kimq.workers.dev/api/auth/callback/google` disimpan — client `smart-bank` 4 URI); live `/`, `/set`, `/akaun`, `/admin`, `/privasi`, `/terma`, `/api/chapters`, `/api/auth/providers` (`callbackUrl` `kimq`), `/api/auth/csrf`, `/api/account` 200; webhook tanpa secret 401; URL lama mati 000; login Google admin `hayqalhakimi102@gmail.com` penuh di pelayar lulus (`/akaun` PRO `Si Eqal`, `/admin` `Panel Admin — Semakan Bayaran Manual`); Worker lain akaun turut di `.kimq.workers.dev`. Vercel `https://smartbank-exam.vercel.app` kekal hidup untuk rollback (Neon + R2 dikongsi).
- **Rollback:** `wrangler secret put DATABASE_URL` tidak perlu (data sama); set semula webhook Telegram ke URL Vercel dan arahkan pengguna ke Vercel. Jangan padam projek Vercel/branch Neon sehingga 24 jam stabil.
- **Baki:** domain kustom (jika ada), buang `eqalmbutbitwarden` Owner GCP selepas disahkan, ujian UI penuh production dengan bayaran sebenar, pantau kuota Workers Free (100k req/hari).
