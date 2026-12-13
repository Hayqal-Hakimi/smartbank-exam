import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ChevronLeft, FileDown } from 'lucide-react'
import { QUESTIONS, filterQuestions, getChapter, parseFilters, type Question } from '@/lib/mock-data'
import { parseBabParam } from '@/lib/sets'
import { ChapterChip, DemoNote, PageTitle } from '@/components/shared'
import { QuestionCard } from '@/components/question-card'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export const metadata: Metadata = { title: 'Soalan Pantas — SmartBank Study' }

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

const JENIS = [
  { value: 'semua', label: 'Semua' },
  { value: 'objektif', label: 'Objektif' },
  { value: 'subjektif', label: 'Subjektif' },
] as const

export default async function PantasPage({ searchParams }: Props) {
  const sp = await searchParams
  const bab = parseBabParam(typeof sp.bab === 'string' ? sp.bab : null)
  const { jenis } = parseFilters(sp)

  if (bab.length === 0) notFound()

  const semua = bab.flatMap((k) => filterQuestions(k, jenis))
  const senarai: Question[] = semua.length > 0 ? semua : QUESTIONS.filter((q) => bab.includes(q.babUtama))
  const query = `bab=${bab.join(',')}${jenis === 'semua' ? '' : `&jenis=${jenis}`}`

  return (
    <div className="flex flex-col gap-3">
      <Link
        href="/"
        className="-ml-2 inline-flex min-h-11 w-fit items-center gap-1 rounded-md px-2 text-sm font-semibold text-primary transition-colors duration-150 hover:bg-accent"
      >
        <ChevronLeft className="size-5" aria-hidden="true" />
        Soalan Pantas
      </Link>

      <PageTitle title="Soalan Pantas" description={`${senarai.length} soalan daripada ${bab.length} bab dipilih.`} />

      <p className="flex flex-wrap gap-1">
        {bab.map((k) => (
          <ChapterChip key={k} kod={k} />
        ))}
        <Link href="/" className="text-xs font-semibold text-primary underline-offset-2 hover:underline">
          Tukar bab
        </Link>
      </p>

      <div role="group" aria-label="Jenis soalan" className="flex gap-2">
        {JENIS.map((opt) => {
          const aktif = jenis === opt.value
          const href = `/pantas?bab=${bab.join(',')}${opt.value === 'semua' ? '' : `&jenis=${opt.value}`}`
          return (
            <Link
              key={opt.value}
              href={href}
              aria-current={aktif ? 'true' : undefined}
              className={cn(
                'flex min-h-11 flex-1 items-center justify-center rounded-md border text-sm font-semibold transition-colors duration-150',
                aktif
                  ? 'border-primary bg-primary text-primary-fg'
                  : 'border-border bg-surface text-text hover:border-primary hover:bg-accent',
              )}
            >
              {opt.label}
            </Link>
          )
        })}
      </div>

      {senarai.length === 0 ? (
        <div className="flex flex-col items-start gap-2 rounded-lg border border-dashed bg-surface p-4">
          <p className="text-sm leading-relaxed text-muted">
            Tiada soalan jenis ini dalam bab dipilih. Cuba jenis lain atau tukar bab.
          </p>
          <Link href={`/pantas?bab=${bab.join(',')}`} className="text-sm font-semibold text-primary">
            Semua jenis
          </Link>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {senarai.map((q) => (
            <li key={q.id}>
              <QuestionCard question={q} query={`?${query}`} />
            </li>
          ))}
        </ul>
      )}

      <div className="sticky bottom-16 z-10 -mx-4 flex flex-col gap-1 border-t bg-surface px-4 py-3">
        <Button disabled className="w-full">
          <FileDown aria-hidden="true" />
          Jana PDF
        </Button>
        <DemoNote />
      </div>

      <p className="text-xs leading-relaxed text-muted">
        {`Bab tersedia: ${bab.map((k) => getChapter(k)?.nama ?? k).join(' · ')}`}
      </p>
    </div>
  )
}
