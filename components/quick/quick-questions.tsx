'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Lock } from 'lucide-react'
import { QUESTIONS, filterQuery, filterQuestions, type TypeFilter } from '@/lib/mock-data'
import { ChapterPicker } from '@/components/quick/chapter-picker'
import { QuestionCard, QuestionCardSkeleton } from '@/components/question-card'
import { PageTitle } from '@/components/shared'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

const TYPE_OPTIONS: { value: TypeFilter; label: string }[] = [
  { value: 'semua', label: 'Semua' },
  { value: 'objektif', label: 'Objektif' },
  { value: 'subjektif', label: 'Subjektif' },
]

const DEMO_LOAD_MS = 800

export function QuickQuestions({
  initialBab,
  initialJenis,
}: {
  initialBab: string | null
  initialJenis: TypeFilter
}) {
  const router = useRouter()
  const [bab, setBabState] = useState(initialBab)
  const [jenis, setJenisState] = useState<TypeFilter>(initialJenis)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const t = setTimeout(() => setLoading(false), DEMO_LOAD_MS)
    return () => clearTimeout(t)
  }, [])

  function apply(nextBab: string | null, nextJenis: TypeFilter) {
    setBabState(nextBab)
    setJenisState(nextJenis)
    router.replace(`/${filterQuery(nextBab, nextJenis)}`, { scroll: false })
  }

  const results = filterQuestions(bab, jenis)
  const query = filterQuery(bab, jenis)

  return (
    <div className="flex flex-col gap-4">
      <PageTitle title="Soalan Pantas" description={`${QUESTIONS.length} soalan demo SPM Matematik, tapis ikut bab dan jenis.`} />

      <div className="flex flex-col gap-2">
        <ChapterPicker value={bab} onChange={(k) => apply(k, jenis)} />

        <div role="group" aria-label="Jenis soalan" className="flex gap-2">
          {TYPE_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              aria-pressed={jenis === opt.value}
              onClick={() => apply(bab, opt.value)}
              className={cn(
                'min-h-11 flex-1 rounded-md border text-sm font-semibold transition-colors duration-150',
                jenis === opt.value
                  ? 'border-primary bg-primary text-primary-fg'
                  : 'border-border bg-surface text-text hover:border-primary hover:bg-accent',
              )}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="flex gap-2">
          <LockedFilter label="Tahun" />
          <LockedFilter label="Negeri" />
        </div>
      </div>

      <section className="flex flex-col gap-3" aria-labelledby="hasil" aria-busy={loading}>
        <h2 id="hasil" aria-live="polite" className="text-sm font-semibold">
          {loading ? 'Memuat soalan…' : `${results.length} soalan`}
        </h2>

        {loading ? (
          <div className="flex flex-col gap-3">
            <QuestionCardSkeleton />
            <QuestionCardSkeleton />
            <QuestionCardSkeleton />
          </div>
        ) : results.length > 0 ? (
          <ul className="flex flex-col gap-3">
            {results.map((q) => (
              <li key={q.id}>
                <QuestionCard question={q} query={query} />
              </li>
            ))}
          </ul>
        ) : (
          <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed bg-surface p-4 text-center">
            <p className="text-sm leading-relaxed text-muted text-pretty">
              Tiada soalan untuk penapis ini. Cuba jenis lain atau pilih bab berbeza.
            </p>
            <Button variant="outline" onClick={() => apply(null, 'semua')}>
              Tetapkan semula penapis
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
      aria-label={`Tapis ${label}, perlu pelan RM10`}
      className="flex min-h-11 flex-1 items-center justify-between gap-2 rounded-md border bg-surface px-3 text-sm opacity-50"
    >
      <span>{label}</span>
      <span className="flex items-center gap-1 text-xs font-semibold">
        <Lock className="size-4" aria-hidden="true" />
        RM10
      </span>
    </button>
  )
}
