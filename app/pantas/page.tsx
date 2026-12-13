import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { ChevronLeft, FileDown } from 'lucide-react'
import { QUESTIONS, getChapter, type Question } from '@/lib/mock-data'
import { parseBabParam } from '@/lib/sets'
import { ChapterChip, DemoNote, PageTitle } from '@/components/shared'
import { QuestionCard } from '@/components/question-card'
import { Button } from '@/components/ui/button'

export const metadata: Metadata = { title: 'Soalan Pantas — SmartBank Study' }

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

const JENIS = { campur: 'Campur', objektif: 'Objektif', subjektif: 'Subjektif' } as const
type Jenis = keyof typeof JENIS

function isJenis(v: string | null): v is Jenis {
  return v === 'campur' || v === 'objektif' || v === 'subjektif'
}

export default async function PantasPage({ searchParams }: Props) {
  const sp = await searchParams
  const bab = parseBabParam(typeof sp.bab === 'string' ? sp.bab : null)
  const jenisParam = typeof sp.jenis === 'string' ? sp.jenis : null

  if (bab.length === 0 || !isJenis(jenisParam)) redirect('/')

  const senarai: Question[] = QUESTIONS.filter(
    (q) => bab.includes(q.babUtama) && (jenisParam === 'campur' || q.jenis === jenisParam),
  )
  const query = `bab=${bab.join(',')}&jenis=${jenisParam}`

  return (
    <div className="flex flex-col gap-3">
      <Link
        href="/"
        className="-ml-2 inline-flex min-h-11 w-fit items-center gap-1 rounded-md px-2 text-sm font-semibold text-primary transition-colors duration-150 hover:bg-accent"
      >
        <ChevronLeft className="size-5" aria-hidden="true" />
        Soalan Pantas
      </Link>

      <PageTitle
        title="Soalan anda"
        description={`${senarai.length} soalan ${JENIS[jenisParam]} daripada ${bab.length} bab.`}
      />

      <p className="flex flex-wrap items-center gap-1">
        {bab.map((k) => (
          <ChapterChip key={k} kod={k} />
        ))}
        <Link href="/" className="text-xs font-semibold text-primary underline-offset-2 hover:underline">
          Tukar pilihan
        </Link>
      </p>

      {senarai.length === 0 ? (
        <div className="flex flex-col items-start gap-2 rounded-lg border border-dashed bg-surface p-4">
          <p className="text-sm leading-relaxed text-muted">
            {`Tiada soalan ${JENIS[jenisParam].toLowerCase()} dalam bab yang dipilih.`}
          </p>
          <Link href="/" className="text-sm font-semibold text-primary">
            Pilih jenis lain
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
