import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { QUESTIONS, filterQuery, filterQuestions, getChapter, parseFilters, type Question } from '@/lib/mock-data'
import { AnswerBadge, ChapterChip, NeutralChip, QuestionImagePlaceholder } from '@/components/shared'
import { AnswerSheet } from '@/components/answer-sheet'
import { buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'

type Props = {
  params: Promise<{ id: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params
  const q = QUESTIONS.find((x) => x.id === id)
  return { title: q ? `${q.kertas} hlm ${q.halaman} — SmartBank Study` : 'Soalan — SmartBank Study' }
}

function explanation(q: Question) {
  if (q.jawapan === 'ada_skema') return 'Skema pemarkahan daripada kertas sumber tersedia.'
  if (q.jawapan === 'cadangan_sahaja') return 'Fail ini cadangan jawapan, bukan peraturan pemarkahan rasmi.'
  if (q.puncaTiada === 'carian') return 'Skema untuk soalan ini belum dijumpai. Soalan masih boleh dipraktikkan.'
  return 'Kertas sumber ini tiada skema jawapan. Soalan masih boleh dipraktikkan.'
}

export default async function QuestionPage({ params, searchParams }: Props) {
  const { id } = await params
  const { bab, jenis } = parseFilters(await searchParams)
  const q = QUESTIONS.find((x) => x.id === id)
  if (!q) notFound()

  const query = filterQuery(bab, jenis)
  const list = filterQuestions(bab, jenis)
  const inList = list.some((x) => x.id === q.id)
  const nav = inList ? list : QUESTIONS
  const navQuery = inList ? query : ''
  const index = nav.findIndex((x) => x.id === q.id)
  const prev = nav[index - 1]
  const next = nav[index + 1]
  const utama = getChapter(q.babUtama)

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <Link
          href={`/${query}`}
          className="-ml-2 inline-flex min-h-11 items-center gap-1 rounded-md px-2 text-sm font-semibold text-primary transition-colors duration-150 hover:bg-accent"
        >
          <ChevronLeft className="size-5" aria-hidden="true" />
          Soalan Pantas
        </Link>
        <span className="text-sm font-semibold tabular-nums text-muted" aria-label={`Soalan ${index + 1} daripada ${nav.length}`}>
          {`${index + 1} / ${nav.length}`}
        </span>
      </div>

      <div className="flex flex-col">
        <h1 className="text-base font-semibold text-balance">{q.kertas}</h1>
        <p className="text-sm text-muted tabular-nums">
          {`Halaman ${q.halaman} · ${q.markah !== null ? `${q.markah} markah` : 'Objektif'}`}
        </p>
      </div>

      <QuestionImagePlaceholder className="mx-auto h-[40vh] max-h-[45vh] max-w-full rounded-lg object-contain" />

      <section aria-label="Jawapan" className="flex flex-col gap-2 rounded-lg border bg-surface p-3">
        <div>
          <AnswerBadge jawapan={q.jawapan} />
        </div>
        {q.jawapan !== 'tiada' && <AnswerSheet kertas={q.kertas} jawapan={q.jawapan} />}
        <p className="text-sm leading-relaxed text-muted text-pretty">{explanation(q)}</p>
      </section>

      <nav aria-label="Navigasi soalan" className="grid grid-cols-2 gap-2">
        <PagerLink href={prev ? `/soalan/${prev.id}${navQuery}` : null} dir="prev" />
        <PagerLink href={next ? `/soalan/${next.id}${navQuery}` : null} dir="next" />
      </nav>

      <section aria-label="Butiran" className="rounded-lg border bg-surface px-3">
        <dl className="flex flex-col divide-y text-sm">
          <div className="flex flex-col gap-2 py-3">
            <dt className="text-xs text-muted">Bab utama</dt>
            <dd className="flex items-center gap-2">
              <ChapterChip kod={q.babUtama} />
              <span className="leading-snug">{utama?.nama}</span>
            </dd>
          </div>
          {q.babSampingan.length > 0 && (
            <div className="flex flex-col gap-2 py-3">
              <dt className="text-xs text-muted">Bab sampingan</dt>
              <dd className="flex flex-col gap-2">
                {q.babSampingan.map((kod) => (
                  <span key={kod} className="flex items-center gap-2">
                    <ChapterChip kod={kod} variant="outline" />
                    <span className="leading-snug">{getChapter(kod)?.nama}</span>
                  </span>
                ))}
              </dd>
            </div>
          )}
          <div className="flex min-h-11 items-center justify-between gap-3 py-3">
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

function PagerLink({ href, dir }: { href: string | null; dir: 'prev' | 'next' }) {
  const content =
    dir === 'prev' ? (
      <>
        <ChevronLeft aria-hidden="true" />
        Sebelumnya
      </>
    ) : (
      <>
        Seterusnya
        <ChevronRight aria-hidden="true" />
      </>
    )
  const cls = cn(buttonVariants({ variant: 'outline' }), 'w-full')
  if (!href) {
    return (
      <span aria-disabled="true" className={cls}>
        {content}
      </span>
    )
  }
  return (
    <Link href={href} className={cls}>
      {content}
    </Link>
  )
}
