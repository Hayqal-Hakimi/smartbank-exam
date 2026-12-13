'use client'

import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { CHAPTERS, QUESTIONS, type JenisSoalan } from '@/lib/mock-data'
import { ChapterPicker } from '@/components/quick/chapter-picker'
import { QuestionCard } from '@/components/question-card'
import { LockNote, PageTitle, SectionHeading } from '@/components/shared'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

type TypeFilter = 'semua' | JenisSoalan

const TYPE_OPTIONS: { value: TypeFilter; label: string }[] = [
  { value: 'semua', label: 'Semua' },
  { value: 'objektif', label: 'Objektif' },
  { value: 'subjektif', label: 'Subjektif' },
]

export function QuickQuestions() {
  const [bab, setBab] = useState<string | null>(null)
  const [jenis, setJenis] = useState<TypeFilter>('semua')

  const results = QUESTIONS.filter(
    (q) => (bab === null || q.babUtama === bab) && (jenis === 'semua' || q.jenis === jenis),
  )

  return (
    <div className="flex flex-col gap-4">
      <PageTitle
        title="Soalan Pantas"
        description={`${CHAPTERS.length} bab, ${QUESTIONS.length} soalan demo. Pilih bab, kemudian tapis jenis.`}
      />

      <ChapterPicker value={bab} onChange={setBab} />

      <div className="flex flex-col gap-2">
        <div role="group" aria-label="Jenis soalan" className="flex gap-1 rounded-lg border bg-surface p-1">
          {TYPE_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              aria-pressed={jenis === opt.value}
              onClick={() => setJenis(opt.value)}
              className={cn(
                'min-h-11 flex-1 rounded-md text-sm font-semibold transition-colors duration-150',
                jenis === opt.value ? 'bg-primary text-primary-fg' : 'text-muted hover:bg-accent hover:text-text',
              )}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <LockedFilter label="Tahun" />
          <LockedFilter label="Negeri" />
        </div>
        <LockNote>Tapis tahun dan negeri: RM10 sahaja</LockNote>
      </div>

      <section className="flex flex-col gap-3" aria-labelledby="hasil">
        <SectionHeading>
          <span id="hasil" aria-live="polite">
            {results.length} soalan
          </span>
        </SectionHeading>

        {results.length > 0 ? (
          <ul className="flex flex-col gap-3">
            {results.map((q) => (
              <li key={q.id}>
                <QuestionCard question={q} />
              </li>
            ))}
          </ul>
        ) : (
          <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed bg-surface p-4 text-center">
            <p className="text-sm text-muted">Tiada soalan untuk penapis ini dalam data demo.</p>
            <Button
              variant="outline"
              onClick={() => {
                setBab(null)
                setJenis('semua')
              }}
            >
              Kosongkan penapis
            </Button>
          </div>
        )}
      </section>
    </div>
  )
}

function LockedFilter({ label }: { label: string }) {
  return (
    <button
      type="button"
      disabled
      aria-label={`Tapis ${label}, RM10 sahaja`}
      className="flex min-h-11 items-center justify-between gap-2 rounded-md border bg-surface px-3 text-sm opacity-50"
    >
      {label}
      <ChevronDown className="size-4" aria-hidden="true" />
    </button>
  )
}
