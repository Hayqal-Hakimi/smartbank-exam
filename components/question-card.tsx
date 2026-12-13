import Link from 'next/link'
import type { Question } from '@/lib/mock-data'
import { AnswerBadge, ChapterChip, QuestionImagePlaceholder } from '@/components/shared'

export function QuestionCard({ question, query = '' }: { question: Question; query?: string }) {
  return (
    <Link
      href={`/soalan/${question.id}${query}`}
      className="flex h-full min-h-24 gap-3 rounded-lg border bg-surface p-3 transition-colors duration-150 hover:border-primary"
    >
      <QuestionImagePlaceholder className="w-14 shrink-0 self-start" />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex flex-col">
          <p className="truncate text-sm font-semibold">{question.kertas}</p>
          <p className="text-xs text-muted tabular-nums">
            {`Halaman ${question.halaman} · ${question.markah !== null ? `${question.markah} markah` : 'Objektif'}`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ChapterChip kod={question.babUtama} />
          <AnswerBadge jawapan={question.jawapan} />
        </div>
      </div>
    </Link>
  )
}

export function QuestionCardSkeleton() {
  return (
    <div aria-hidden="true" className="flex min-h-24 gap-3 rounded-lg border border-dashed bg-surface p-3">
      <div className="aspect-[3/4] w-14 shrink-0 rounded-md bg-surface-2" />
      <div className="flex flex-1 flex-col gap-2">
        <div className="h-4 w-3/4 rounded-sm bg-surface-2" />
        <div className="h-3 w-1/3 rounded-sm bg-surface-2" />
        <div className="h-6 w-1/2 rounded-sm bg-surface-2" />
      </div>
    </div>
  )
}
