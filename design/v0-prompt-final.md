# Prompt v0 — PEMBETULAN TERAKHIR (baki ~$0.70)

> Tampal sebagai **satu** mesej. Buat ikut turutan. Jangan tambah ciri lain.
> Selepas ini semua pembetulan dibuat sendiri dalam repo.

---

FINAL FIX. Lakukan semua di bawah, jangan reka ciri baharu.

## 1. PALING PENTING — Soalan Pantas masih guna dropdown

Buang butang pemilih bab yang ada chevron ("Bab — Semua bab"). Jangan guna `<select>` atau dropdown.

Ganti dengan **accordion tertutup secara lalai**:
- baris pertama: `Semua bab`
- kumpulan `Tingkatan 4 (10)` dan `Tingkatan 5 (8)`
- setiap baris: kod (`T4-B1`), nama bab, bilangan soalan (`3 soalan` / `0 soalan`)
- tinggi baris 44px, keadaan terpilih = border `--primary` + tanda semak

Skrin pertama mesti tunjuk **senarai soalan**, bukan senarai bab.

## 2. Buang keadaan memuat 800ms pada Soalan Pantas

Sekarang skrin pertama kosong dengan teks "Memuat soalan..." + 3 skeleton. Data mock statik — papar terus, tiada kelewatan. Jika mahu skeleton, maksimum 150ms.

## 3. BUANG langkah "Semak soalan" sepenuhnya

Set soalan boleh sampai ~40 halaman, jadi pelajar **tidak perlu** semak unit satu per satu.

- Padam penggunaan `ReviewList` dalam set-builder.
- Padam fail `components/set/review-list.tsx` jika tidak digunakan lagi.
- Jangan tinggalkan import yang tidak dipakai.

## 4. Aliran Set Soalan = 2 langkah sahaja

- **Langkah 1** — senarai bab **dilipat (tertutup lalai)**. Header kad: `0/6 bab dipilih`. Butang `Seterusnya` **dibuang** daripada kad bab.
- **Langkah 2** — pilih jenis set: tiga kad ringkas (Subjektif 100 markah · Campur 100 markah, objektif maks 20 · Objektif 40 soalan).
- Selepas jenis dipilih: satu baris ringkasan `3 bab · Subjektif · 100 markah`, kemudian butang `Jana PDF` (disabled, nota "demo sahaja") dan `Simpan set` (RM10).
- Indikator langkah: `Langkah 1` dan `Langkah 2` sahaja. Tiada kad langkah ke-3.

## 5. Sasaran tekan

Seluruh baris bab/checkbox boleh ditekan (min 44px, `<input>` dalam `<label>` penuh). Bab `0 soalan` kekal kelihatan tetapi disabled.

## Jangan ubah

Token warna · badge tiga jenis jawapan · skrin butiran soalan · skrin akaun · medan data.

## Mesej akhir (3 baris sahaja)

1. Dropdown dibuang?
2. `ReviewList` dibuang?
3. Langkah jadi 2?
