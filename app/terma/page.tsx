import type { Metadata } from 'next'
import Link from 'next/link'
import { PageTitle } from '@/components/shared'
import { DONATION_WHATSAPP_NUMBER } from '@/lib/config'

export const metadata: Metadata = {
  title: 'Terma Perkhidmatan — SmartBank Study',
  description: 'Terma perkhidmatan SmartBank Study: pelan, bayaran, tanggungjawab pengguna dan penafian.',
}

const whatsappUrl = DONATION_WHATSAPP_NUMBER
  ? `https://wa.me/${DONATION_WHATSAPP_NUMBER}?text=${encodeURIComponent('Hai, saya ada pertanyaan tentang Terma Perkhidmatan SmartBank Study.')}`
  : null

export default function TermaPage() {
  return (
    <div className="flex flex-col gap-4 md:mx-auto md:w-full md:max-w-2xl">
      <Link
        href="/"
        className="inline-flex min-h-11 w-fit items-center gap-1.5 self-start rounded-md px-1 text-sm font-semibold text-primary underline-offset-2 hover:underline"
      >
        <span aria-hidden="true">←</span> Laman utama
      </Link>
      <PageTitle
        title="Terma Perkhidmatan"
        description="Kemas kini terakhir: 25 Disember 2026. Dengan menggunakan SmartBank Study, anda bersetuju dengan terma di bawah."
      />

      <section className="flex flex-col gap-2 rounded-lg border bg-surface p-3">
        <h2 className="text-sm font-semibold">1. Perkhidmatan</h2>
        <p className="text-xs leading-relaxed text-muted">
          SmartBank Study menyediakan bank soalan SPM bagi subjek teras yang tersedia, penjanaan set latihan serta
          PDF untuk kegunaan pembelajaran peribadi. Akses akaun menggunakan log masuk Google.
        </p>
      </section>

      <section className="flex flex-col gap-2 rounded-lg border bg-surface p-3">
        <h2 className="text-sm font-semibold">2. Pelan dan kuota</h2>
        <ul className="flex list-disc flex-col gap-1 pl-5 text-xs leading-relaxed text-muted">
          <li>Pelan Percuma, PRO (RM5 / 28 hari) dan MAX (RM8 / 28 hari) tertakluk kepada kuota yang dipaparkan di halaman Akaun.</li>
          <li>Had peranti dan akaun dikenakan untuk melindungi perkhidmatan.</li>
          <li>Pelan berbayar aktif selepas pembayaran disahkan oleh admin.</li>
        </ul>
      </section>

      <section className="flex flex-col gap-2 rounded-lg border bg-surface p-3">
        <h2 className="text-sm font-semibold">3. Bayaran</h2>
        <p className="text-xs leading-relaxed text-muted">
          Bayaran dibuat melalui QR DuitNow/TNG yang dihantar melalui bot Telegram, kemudian pengguna menghantar
          ID transaksi dan tempat transaksi di halaman Akaun untuk semakan manual admin. Sila pastikan maklumat
          yang dihantar adalah benar. Bayaran yang telah diluluskan adalah muktamad; hubungi sokongan untuk
          sebarang pertanyaan.
        </p>
      </section>

      <section className="flex flex-col gap-2 rounded-lg border bg-surface p-3">
        <h2 className="text-sm font-semibold">4. Tanggungjawab pengguna</h2>
        <ul className="flex list-disc flex-col gap-1 pl-5 text-xs leading-relaxed text-muted">
          <li>Jangan kongsi akaun, menjual semula atau menyalin kandungan untuk diedarkan.</li>
          <li>Jangan cuba memintas kuota, had peranti atau sistem keselamatan.</li>
          <li>Gunakan ID transaksi yang sah dan bukan milik orang lain.</li>
        </ul>
      </section>

      <section className="flex flex-col gap-2 rounded-lg border bg-surface p-3">
        <h2 className="text-sm font-semibold">5. Penafian</h2>
        <p className="text-xs leading-relaxed text-muted">
          Kandungan disediakan sebagai bahan bantuan pembelajaran tanpa jaminan markah peperiksaan. Kami boleh
          menyelenggara, mengubah atau menamatkan sebahagian perkhidmatan pada bila-bila masa.
        </p>
      </section>

      <section className="flex flex-col gap-2 rounded-lg border bg-surface p-3">
        <h2 className="text-sm font-semibold">6. Perubahan dan hubungan</h2>
        <p className="text-xs leading-relaxed text-muted">
          Terma boleh dikemas kini dari semasa ke semasa. Untuk pertanyaan, hubungi sokongan melalui WhatsApp.
        </p>
        {whatsappUrl ? (
          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex min-h-11 items-center justify-center rounded-md bg-whatsapp px-3 text-sm font-semibold text-white"
          >
            Hubungi WhatsApp
          </a>
        ) : null}
        <p className="flex flex-wrap items-center gap-1 text-xs leading-relaxed text-muted">
          <span>Sila baca juga</span>
          <Link href="/privasi" className="inline-flex min-h-11 items-center font-semibold text-primary underline">
            Dasar Privasi
          </Link>
          <span>.</span>
        </p>
      </section>
    </div>
  )
}
