import Link from 'next/link'
import type { Question } from '@/lib/mock-data'
import { AnswerBadge, ChapterChip, QuestionImagePlaceholder } from '@/components/shared'

export function QuestionCard({ question }: { question: Question }) {
  return (
    <Link
      href={`/soalan/${question.id}`}
      className="flex h-full gap-3 rounded-lg border bg-surface p-3 transition-colors duration-150 hover:border-primary"
    >
      <QuestionImagePlaceholder className="w-16 shrink-0 self-start" />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <p className="truncate text-sm font-semibold">{question.kertas}</p>
        <p className="line-clamp-2 h-10 text-sm leading-5 text-muted">{question.ringkasan}</p>
        <div className="flex h-6 items-center gap-2">
          <ChapterChip kod={question.babUtama} />
          <span className="text-xs font-semibold">
            {question.markah !== null ? `${question.markah} markah` : 'Objektif'}
          </span>
        </div>
        <div className="h-6">
          <AnswerBadge jawapan={question.jawapan} />
        </div>
      </div>
    </Link>
  )
}
