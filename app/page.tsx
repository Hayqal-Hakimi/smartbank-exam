import type { Metadata } from 'next'
import { MorphLink } from '@/components/morph-link'
import { PageTitle } from '@/components/shared'
import { CHAPTERS } from '@/lib/chapters'
import { getChapterCounts } from '@/lib/initial-data'
import { cn } from '@/lib/utils'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Pilih Subjek — SmartBank Study',
  description: 'Pilih subjek teras SPM untuk praktik soalan.',
}

type Subjek = {
  kod: string
  nama: string
  meta?: string
  href?: string
}

const SUBJEK: Subjek[] = [
  { kod: 'MAT', nama: 'Matematik' },
  { kod: 'BM', nama: 'Bahasa Melayu' },
  { kod: 'BI', nama: 'Bahasa Inggeris' },
  { kod: 'SEJ', nama: 'Sejarah' },
  { kod: 'PI', nama: 'Pendidikan Islam' },
  { kod: 'SAINS', nama: 'Sains' },
]

export default async function Page() {
  const { counts } = await getChapterCounts(null)
  const jumlahSoalan = Object.values(counts).reduce((jumlah, n) => jumlah + n, 0)
  const subjek = SUBJEK.map((s) =>
    s.kod === 'MAT'
      ? {
          ...s,
          meta: `${CHAPTERS.length} bab · ${jumlahSoalan.toLocaleString('ms-MY')} soalan`,
          href: '/matematik',
        }
      : s,
  )

  return (
    <div className="flex flex-1 flex-col gap-4">
      <PageTitle title="Pilih subjek" description="Praktik soalan ikut subjek." />

      <section aria-labelledby="subjek-teras" className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <h2 id="subjek-teras" className="text-sm font-semibold">
            Subjek teras SPM
          </h2>
          <p className="text-xs text-muted">{`${subjek.length} subjek`}</p>
        </div>

        <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4">
          {subjek.map((s, i) => {
            const tersedia = Boolean(s.href)
            const isi = (
              <>
                <span
                  aria-hidden="true"
                  className={cn(
                    'flex size-10 items-center justify-center rounded-lg font-bold',
                    s.kod.length >= 5 ? 'text-[11px]' : 'text-xs',
                    tersedia ? 'bg-primary text-primary-fg' : 'bg-surface-2 text-muted',
                  )}
                >
                  {s.kod}
                </span>
                <span className="mt-3 text-sm font-semibold leading-tight">{s.nama}</span>
                {s.meta && <span className="mt-1 text-xs tabular-nums text-muted">{s.meta}</span>}
                <span
                  className={cn(
                    'mt-auto pt-3 text-xs',
                    tersedia ? 'font-bold text-primary' : 'font-medium text-muted',
                  )}
                >
                  {tersedia ? (
                    <>
                      Buka <span aria-hidden="true">›</span>
                    </>
                  ) : (
                    'Akan datang'
                  )}
                </span>
              </>
            )

            return (
              <li
                key={s.kod}
                className="motion-masuk flex"
                style={{ animationDelay: `${Math.min(i * 30, 60)}ms` }}
              >
                {s.href ? (
                  <MorphLink
                    href={s.href}
                    morph="matematik"
                    className="vt-matematik-kad flex min-h-[140px] w-full flex-col rounded-xl border-2 border-primary bg-accent p-3 transition-[color,background-color,border-color,transform] duration-150 hover:bg-primary/10 motion-safe:active:scale-[0.98] motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                  >
                    {isi}
                  </MorphLink>
                ) : (
                  <div className="flex min-h-[140px] w-full flex-col rounded-xl border bg-surface p-3">
                    {isi}
                  </div>
                )}
              </li>
            )
          })}
        </ul>

        <p className="text-xs leading-relaxed text-muted">Subjek baharu akan ditambah berperingkat.</p>
      </section>
    </div>
  )
}
