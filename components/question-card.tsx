'use client'

import Link from 'next/link'
import type { JenisJawapan } from '@/lib/sets'
import { AnswerBadge, ChapterChip, NeutralChip, QuestionImagePlaceholder } from '@/components/shared'

export type QuestionCardData = {
  id: string
  paparanKertas: string
  nomborSoalan: number | null
  jenis: 'objektif' | 'subjektif'
  babUtama: string
  babSampingan?: string[]
  markah: number
  jawapanStatus: JenisJawapan
  adaImej: boolean
  bercampur?: boolean
}

export function QuestionCard({
  question,
  index,
  query = '',
  watermark,
}: {
  question: QuestionCardData
  index?: number
  query?: string
  watermark?: string
}) {
  const imejUrl = question.adaImej
    ? `/api/imej/${encodeURIComponent(question.id)}?jenis=soalan${query ? `&${query.replace(/^\?/, '')}` : ''}`
    : null
  const titlePrefix = index !== undefined ? `${index + 1}. ` : ''
  const babSampingan = (question.babSampingan ?? []).filter((kod) => kod !== question.babUtama)
  const metaLine = `${question.nomborSoalan ? `Soalan ${question.nomborSoalan} · ` : ''}${
    question.jenis === 'objektif' ? 'Objektif (1 markah)' : `${question.markah} markah`
  }`

  return (
    <Link
      href={`/soalan/${encodeURIComponent(question.id)}${query}`}
      className="flex h-full min-h-24 gap-3 rounded-lg border bg-surface p-3 transition-[color,background-color,border-color,transform] duration-150 hover:border-primary motion-safe:active:scale-[0.98] motion-reduce:transition-none"
    >
      {imejUrl ? (
        <span className="imej-lindungi relative block aspect-[3/4] w-16 shrink-0 self-start overflow-hidden rounded-md border bg-surface-2">
          <img
            src={imejUrl}
            alt={`Pratonton ${question.paparanKertas}`}
            loading="lazy"
            draggable={false}
            onContextMenu={(event) => event.preventDefault()}
            className="imej-lindungi size-full object-cover object-top select-none"
          />
          {watermark && (
            <span
              aria-hidden="true"
              className="imej-watermark pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden text-center text-[7px] leading-tight font-semibold break-all text-text/30 select-none"
            >
              {watermark}
            </span>
          )}
        </span>
      ) : (
        <QuestionImagePlaceholder className="w-16 shrink-0 self-start" />
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex flex-col">
          <p className="truncate text-sm font-semibold">{`${titlePrefix}${question.paparanKertas}`}</p>
          <p className="text-xs text-muted tabular-nums">{metaLine}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ChapterChip kod={question.babUtama} />
          {babSampingan.map((kod) => (
            <ChapterChip key={kod} kod={kod} variant="outline" />
          ))}
          {question.bercampur && <NeutralChip>Bercampur</NeutralChip>}
          <AnswerBadge jawapan={question.jawapanStatus} />
        </div>
      </div>
    </Link>
  )
}

export function QuestionCardSkeleton() {
  return (
    <div aria-hidden="true" className="flex min-h-24 gap-3 rounded-lg border border-dashed bg-surface p-3">
      <div className="aspect-[3/4] w-16 shrink-0 rounded-md bg-surface-2" />
      <div className="flex flex-1 flex-col gap-2">
        <div className="h-4 w-3/4 rounded-sm bg-surface-2" />
        <div className="h-3 w-1/3 rounded-sm bg-surface-2" />
        <div className="h-6 w-1/2 rounded-sm bg-surface-2" />
      </div>
    </div>
  )
}
