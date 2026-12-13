import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ChevronLeft } from 'lucide-react'
import { QUESTIONS, getChapter, type Question } from '@/lib/mock-data'
import { AnswerBadge, ChapterChip, DemoNote, NeutralChip, QuestionImagePlaceholder } from '@/components/shared'
import { Button } from '@/components/ui/button'

export function generateStaticParams() {
  return QUESTIONS.map((q) => ({ id: q.id }))
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params
  const q = QUESTIONS.find((x) => x.id === id)
  return { title: q ? `${q.kertas} hlm ${q.halaman} — SmartBank Study` : 'Soalan — SmartBank Study' }
}

function explanation(q: Question) {
  if (q.jawapan === 'ada_skema') return 'Skema pemarkahan daripada kertas sumber tersedia.'
  if (q.jawapan === 'cadangan_sahaja') return 'Fail ini cadangan jawapan, bukan peraturan pemarkahan rasmi.'
  if (q.puncaTiada === 'carian')
    return 'Skema untuk soalan ini belum dijumpai. Kami sedang cari; soalan masih boleh dipraktikkan.'
  return 'Kertas sumber ini tiada skema jawapan. Soalan masih boleh dipraktikkan; markah ikut kertas soalan.'
}

export default async function QuestionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const q = QUESTIONS.find((x) => x.id === id)
  if (!q) notFound()

  const utama = getChapter(q.babUtama)

  return (
    <div className="flex flex-col gap-4">
      <Link
        href="/"
        className="-ml-2 inline-flex min-h-11 w-fit items-center gap-1 rounded-md px-2 text-sm font-semibold text-primary transition-colors duration-150 hover:bg-accent"
      >
        <ChevronLeft className="size-5" aria-hidden="true" />
        Soalan Pantas
      </Link>

      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold text-balance">{q.kertas}</h1>
        <p className="text-sm text-muted">
          {`Halaman ${q.halaman} · ${q.markah !== null ? `${q.markah} markah` : 'Objektif'}`}
        </p>
      </div>

      <QuestionImagePlaceholder className="w-full rounded-lg" />

      <section aria-label="Jawapan" className="flex flex-col gap-3 rounded-lg border bg-surface p-3">
        <div>
          <AnswerBadge jawapan={q.jawapan} size="lg" />
        </div>
        <p className="text-sm leading-relaxed text-pretty">{explanation(q)}</p>
        {q.jawapan !== 'tiada' && (
          <div className="flex flex-col gap-2">
            <Button disabled className="w-full">
              Cadangan Jawapan
            </Button>
            <DemoNote />
          </div>
        )}
      </section>

      <section aria-label="Butiran" className="rounded-lg border bg-surface px-3">
        <dl className="flex flex-col divide-y text-sm">
          <div className="flex flex-col gap-2 py-3">
            <dt className="text-xs text-muted">Bab utama</dt>
            <dd className="flex items-center gap-2">
              <ChapterChip kod={q.babUtama} />
              <span className="leading-snug">{utama?.nama}</span>
            </dd>
          </div>
          <div className="flex flex-col gap-2 py-3">
            <dt className="text-xs text-muted">Bab sampingan</dt>
            <dd className="flex flex-col gap-2">
              {q.babSampingan.length > 0 ? (
                q.babSampingan.map((kod) => (
                  <span key={kod} className="flex items-center gap-2">
                    <ChapterChip kod={kod} variant="outline" />
                    <span className="leading-snug">{getChapter(kod)?.nama}</span>
                  </span>
                ))
              ) : (
                <span className="text-muted">Tiada</span>
              )}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-3 py-3">
            <dt className="text-xs text-muted">Jenis</dt>
            <dd className="flex items-center gap-2">
              {q.keyakinan < 0.5 && <NeutralChip>tag perlu semakan</NeutralChip>}
              <span className="font-semibold capitalize">{q.jenis}</span>
            </dd>
          </div>
        </dl>
      </section>
    </div>
  )
}
