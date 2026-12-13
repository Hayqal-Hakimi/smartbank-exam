import type { Metadata } from 'next'
import { Check } from 'lucide-react'
import { CURRENT_PLAN, USAGE } from '@/lib/mock-data'
import { DemoNote, PageTitle, QuestionImagePlaceholder, SectionHeading } from '@/components/shared'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export const metadata: Metadata = { title: 'Akaun — SmartBank Study' }

const PLANS = [
  { id: 'percuma', nama: 'Percuma', harga: 'RM0', ciri: ['5 set / 4 hari', '3 PDF / 4 hari', 'Tetingkap bergerak 4 hari'] },
  { id: 'rm5', nama: 'RM5', harga: 'RM5', ciri: ['10 set / hari', '30 PDF / hari'] },
  {
    id: 'rm10',
    nama: 'RM10',
    harga: 'RM10',
    ciri: ['30 set / hari', '60 PDF / hari', 'Tapis tahun', 'Tapis negeri', 'Simpan set'],
  },
]

export default function AkaunPage() {
  return (
    <div className="flex flex-col gap-4">
      <PageTitle title="Akaun" description="Pelan semasa: Percuma. Kiraan di bawah ialah contoh statik." />

      <div className="flex flex-col gap-2">
        <Button variant="outline" disabled className="w-full">
          <GoogleMark />
          Masuk dengan Google
        </Button>
        <DemoNote />
      </div>

      <section aria-labelledby="penggunaan" className="flex flex-col gap-3 rounded-lg border bg-surface p-3">
        <SectionHeading>
          <span id="penggunaan">Penggunaan</span>
        </SectionHeading>
        <Meter label="Set hari ini" guna={USAGE.setHariIni.guna} had={USAGE.setHariIni.had} />
        <Meter label="PDF" guna={USAGE.pdf.guna} had={USAGE.pdf.had} nota="4 hari, tetingkap bergerak" />
      </section>

      <section aria-labelledby="pelan" className="flex flex-col gap-3">
        <SectionHeading>
          <span id="pelan">Pelan</span>
        </SectionHeading>
        <ul className="grid auto-rows-fr gap-2">
          {PLANS.map((p) => {
            const semasa = p.id === CURRENT_PLAN
            return (
              <li
                key={p.id}
                className={cn('flex flex-col gap-2 rounded-lg border bg-surface p-3', semasa && 'border-primary')}
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm font-semibold">{p.nama}</span>
                  {semasa ? (
                    <span className="text-xs font-semibold text-primary">Pelan semasa</span>
                  ) : (
                    <span className="text-xs text-muted">{p.harga}</span>
                  )}
                </div>
                <ul className="flex flex-col gap-1">
                  {p.ciri.map((c) => (
                    <li key={c} className="flex items-center gap-2 text-sm">
                      <Check className="size-4 shrink-0 text-primary" aria-hidden="true" />
                      {c}
                    </li>
                  ))}
                </ul>
              </li>
            )
          })}
        </ul>
      </section>

      <section aria-labelledby="langgan" className="flex flex-col gap-3 rounded-lg border bg-surface p-3">
        <SectionHeading>
          <span id="langgan">Langgan</span>
        </SectionHeading>
        <p className="text-sm leading-relaxed text-muted">Imbas kod QR, bayar, kemudian masukkan ID transaksi.</p>
        <QuestionImagePlaceholder label="kod QR" className="aspect-square w-40 self-center" />
        <form className="flex flex-col gap-2">
          <label htmlFor="id-transaksi" className="text-sm font-semibold">
            ID transaksi
          </label>
          <input
            id="id-transaksi"
            name="id-transaksi"
            inputMode="text"
            autoComplete="off"
            placeholder="cth 2612131045XXXX"
            className="min-h-11 rounded-md border bg-surface px-3 text-sm placeholder:text-muted focus-visible:border-primary"
          />
          <Button type="submit" disabled className="w-full">
            Hantar
          </Button>
          <DemoNote />
        </form>
      </section>
    </div>
  )
}

function Meter({ label, guna, had, nota }: { label: string; guna: number; had: number; nota?: string }) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between text-sm">
        <span>{label}</span>
        <span className="font-semibold tabular-nums">
          {guna}/{had}
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={had}
        aria-valuenow={guna}
        className="h-2 overflow-hidden rounded-sm bg-surface-2"
      >
        <div className="h-full bg-primary" style={{ width: `${(guna / had) * 100}%` }} />
      </div>
      {nota && <span className="text-xs text-muted">{nota}</span>}
    </div>
  )
}

function GoogleMark() {
  return (
    <span
      aria-hidden="true"
      className="flex size-5 items-center justify-center rounded-sm border text-xs font-semibold"
    >
      G
    </span>
  )
}
