import type { Metadata } from 'next'
import Link from 'next/link'
import { PageTitle } from '@/components/shared'
import { DONATION_WHATSAPP_NUMBER } from '@/lib/config'

export const metadata: Metadata = {
  title: 'Dasar Privasi — SmartBank Study',
  description: 'Dasar privasi SmartBank Study: data yang dikumpul, cara digunakan dan hak pengguna.',
}

const whatsappUrl = DONATION_WHATSAPP_NUMBER
  ? `https://wa.me/${DONATION_WHATSAPP_NUMBER}?text=${encodeURIComponent('Hai, saya ada pertanyaan tentang privasi data SmartBank Study.')}`
  : null

export default function PrivasiPage() {
  return (
    <div className="flex flex-col gap-4 md:mx-auto md:w-full md:max-w-2xl">
      <Link
        href="/"
        className="inline-flex min-h-11 w-fit items-center gap-1.5 self-start rounded-md px-1 text-sm font-semibold text-primary underline-offset-2 hover:underline"
      >
        <span aria-hidden="true">←</span> Laman utama
      </Link>
      <PageTitle
        title="Dasar Privasi"
        description="Kemas kini terakhir: 25 Disember 2026. Dasar ini menerangkan cara SmartBank Study mengumpul dan menggunakan data anda."
      />

      <section className="flex flex-col gap-2 rounded-lg border bg-surface p-3">
        <h2 className="text-sm font-semibold">1. Data yang dikumpul</h2>
        <ul className="flex list-disc flex-col gap-1 pl-5 text-xs leading-relaxed text-muted">
          <li>Maklumat akaun Google: nama, alamat e-mel dan gambar profil (jika ada).</li>
          <li>Aktiviti penggunaan: rekod soalan, set dijana, PDF dan kuota pelan.</li>
          <li>Data teknikal: penanda peranti/pelayar dan alamat IP untuk had akaun serta keselamatan.</li>
          <li>Rekod pembayaran: ID transaksi, tempat transaksi, status semakan dan nota admin.</li>
          <li>Set soalan yang disimpan dalam akaun anda.</li>
        </ul>
      </section>

      <section className="flex flex-col gap-2 rounded-lg border bg-surface p-3">
        <h2 className="text-sm font-semibold">2. Cara data digunakan</h2>
        <ul className="flex list-disc flex-col gap-1 pl-5 text-xs leading-relaxed text-muted">
          <li>Menyediakan perkhidmatan bank soalan, penjanaan set dan PDF.</li>
          <li>Mengurus kuota pelan, had peranti dan pencegahan penyalahgunaan.</li>
          <li>Mengesahkan pembayaran dan mengaktifkan pelan berbayar.</li>
          <li>Menghubungi anda bagi urusan sokongan dan pertanyaan pembayaran.</li>
        </ul>
      </section>

      <section className="flex flex-col gap-2 rounded-lg border bg-surface p-3">
        <h2 className="text-sm font-semibold">3. Perkongsian data</h2>
        <p className="text-xs leading-relaxed text-muted">
          Data tidak dijual. Data boleh diproses oleh pembekal infrastruktur yang kami gunakan untuk hosting,
          pangkalan data, penyimpanan imej, log masuk Google, penghantaran QR melalui Telegram dan komunikasi
          WhatsApp, setakat yang perlu untuk operasi perkhidmatan.
        </p>
      </section>

      <section className="flex flex-col gap-2 rounded-lg border bg-surface p-3">
        <h2 className="text-sm font-semibold">4. Cookie dan sesi</h2>
        <p className="text-xs leading-relaxed text-muted">
          Kami menggunakan cookie sesi untuk mengekalkan log masuk Google anda. Tiada iklan atau penjualan data
          kepada pihak ketiga.
        </p>
      </section>

      <section className="flex flex-col gap-2 rounded-lg border bg-surface p-3">
        <h2 className="text-sm font-semibold">5. Hak dan hubungan</h2>
        <p className="text-xs leading-relaxed text-muted">
          Anda boleh meminta salinan, pembetulan atau pemadaman data akaun dengan menghubungi kami. Untuk
          pertanyaan privasi, hubungi sokongan di WhatsApp.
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
          <Link href="/terma" className="inline-flex min-h-11 items-center font-semibold text-primary underline">
            Terma Perkhidmatan
          </Link>
          <span>.</span>
        </p>
      </section>
    </div>
  )
}
