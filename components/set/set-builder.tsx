'use client'

import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { CHAPTERS, QUESTIONS, countQuestionsByChapter, type Question, type Tingkatan } from '@/lib/mock-data'
import { ChapterChip, PageTitle } from '@/components/shared'
import { StepIndicator } from '@/components/set/step-indicator'
import { ReviewList, type Unit } from '@/components/set/review-list'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

const MAX_BAB = 6
const UNIT_TARGET = 10

export type SetType = 'subjektif' | 'campur' | 'objektif'

const SET_TYPES: { value: SetType; nama: string; butiran: string }[] = [
  { value: 'subjektif', nama: 'Subjektif', butiran: '100 markah' },
  { value: 'campur', nama: 'Campur', butiran: '100 markah, objektif maks. 20' },
  { value: 'objektif', nama: 'Objektif', butiran: '40 soalan' },
]

function buildPool(bab: string[], jenis: SetType): Question[] {
  return QUESTIONS.filter((q) => bab.includes(q.babUtama) && (jenis === 'campur' || q.jenis === jenis))
}

/** Data demo: pool kecil diulang dengan halaman berbeza supaya senarai semakan ada 8–10 unit. */
function buildUnits(pool: Question[]): Unit[] {
  if (pool.length === 0) return []
  const count = Math.min(UNIT_TARGET, Math.max(8, pool.length))
  return Array.from({ length: count }, (_, i) => ({ key: `u${i}`, poolIndex: i % pool.length, round: Math.floor(i / pool.length) }))
}

export function SetBuilder() {
  const [step, setStep] = useState<1 | 2 | 3>(1)
  const [babDipilih, setBabDipilih] = useState<string[]>([])
  const [jenisSet, setJenisSet] = useState<SetType | null>(null)
  const [maxError, setMaxError] = useState(false)
  const [units, setUnits] = useState<Unit[]>([])

  function toggleBab(kod: string) {
    if (babDipilih.includes(kod)) {
      setBabDipilih(babDipilih.filter((k) => k !== kod))
      setMaxError(false)
      return
    }
    if (babDipilih.length >= MAX_BAB) {
      setMaxError(true)
      return
    }
    setBabDipilih([...babDipilih, kod])
  }

  const pool = jenisSet ? buildPool(babDipilih, jenisSet) : []

  function goReview() {
    setUnits(buildUnits(pool))
    setStep(3)
  }

  const jenisNama = SET_TYPES.find((s) => s.value === jenisSet)?.nama

  return (
    <div className="flex flex-col gap-4">
      <PageTitle title="Set Soalan" description="Pilih bab, pilih jenis set, kemudian semak setiap soalan." />
      <StepIndicator current={step} />

      <StepSection
        n={1}
        title="Pilih bab"
        current={step}
        summary={`${babDipilih.length}/${MAX_BAB} bab dipilih`}
        chips={babDipilih}
        onEdit={() => setStep(1)}
      >
        {maxError && (
          <p role="alert" className="rounded-md border border-warn px-3 py-2 text-sm font-semibold text-warn">
            Maksimum 6 bab
          </p>
        )}
        {([4, 5] as Tingkatan[]).map((t) => (
          <fieldset key={t} className="flex flex-col gap-1">
            <legend className="pb-1 text-xs font-semibold text-muted">Tingkatan {t}</legend>
            {CHAPTERS.filter((c) => c.tingkatan === t).map((c) => {
              const count = countQuestionsByChapter(c.kod)
              const checked = babDipilih.includes(c.kod)
              const empty = count === 0
              return (
                <label
                  key={c.kod}
                  className={cn(
                    'flex min-h-11 items-center gap-3 rounded-md px-2 py-2 text-sm transition-colors duration-150 has-focus-visible:outline-2 has-focus-visible:outline-primary',
                    empty ? 'cursor-not-allowed opacity-50' : 'cursor-pointer',
                    checked ? 'bg-accent' : !empty && 'hover:bg-surface-2',
                  )}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={empty}
                    onChange={() => toggleBab(c.kod)}
                    className="size-5 shrink-0 accent-primary focus-visible:outline-none"
                  />
                  <span className="w-12 shrink-0 text-xs font-semibold whitespace-nowrap tabular-nums">{c.kod}</span>
                  <span className="min-w-0 flex-1 leading-snug">{c.nama}</span>
                  <span className="shrink-0 text-xs text-muted tabular-nums">{count} soalan</span>
                </label>
              )
            })}
          </fieldset>
        ))}
        <Button className="w-full" disabled={babDipilih.length === 0} onClick={() => setStep(2)}>
          Seterusnya
        </Button>
      </StepSection>

      <StepSection
        n={2}
        title="Pilih jenis set"
        current={step}
        summary={jenisNama ?? 'Belum dipilih'}
        onEdit={() => setStep(2)}
      >
        <div role="radiogroup" aria-label="Jenis set" className="flex flex-col gap-2">
          {SET_TYPES.map((s) => (
            <label
              key={s.value}
              className="flex min-h-14 cursor-pointer items-center gap-3 rounded-md border bg-surface px-3 py-2 transition-colors duration-150 hover:border-primary has-checked:border-primary has-checked:bg-accent has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary"
            >
              <input
                type="radio"
                name="jenis-set"
                value={s.value}
                checked={jenisSet === s.value}
                onChange={() => setJenisSet(s.value)}
                className="size-5 shrink-0 accent-primary focus-visible:outline-none"
              />
              <span className="flex flex-1 items-baseline justify-between gap-2">
                <span className="text-sm font-semibold">{s.nama}</span>
                <span className="text-xs text-muted">{s.butiran}</span>
              </span>
            </label>
          ))}
        </div>
        {jenisSet && pool.length === 0 && (
          <p className="text-sm text-muted">Tiada soalan {jenisNama?.toLowerCase()} dalam bab dipilih. Pilih jenis lain.</p>
        )}
        <Button className="w-full" disabled={!jenisSet || pool.length === 0} onClick={goReview}>
          Semak soalan
        </Button>
      </StepSection>

      {step === 3 && (
        <ReviewList
          units={units}
          pool={pool}
          onChange={setUnits}
        />
      )}
    </div>
  )
}

function StepSection({
  n,
  title,
  current,
  summary,
  chips,
  onEdit,
  children,
}: {
  n: 1 | 2
  title: string
  current: 1 | 2 | 3
  summary: string
  chips?: string[]
  onEdit: () => void
  children: React.ReactNode
}) {
  const open = current === n
  const reachable = current >= n

  if (open) {
    return (
      <section aria-labelledby={`langkah-${n}`} className="flex flex-col gap-3 rounded-lg border border-primary bg-surface p-3">
        <div className="flex items-center justify-between gap-3">
          <h2 id={`langkah-${n}`} className="text-sm font-semibold">{`${n}. ${title}`}</h2>
          <span className="text-xs text-muted tabular-nums">{summary}</span>
        </div>
        {children}
      </section>
    )
  }

  return (
    <section aria-labelledby={`langkah-${n}`} className="rounded-lg border bg-surface">
      <button
        type="button"
        disabled={!reachable}
        aria-expanded={false}
        onClick={onEdit}
        className="flex min-h-14 w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors duration-150 hover:bg-accent disabled:opacity-50 disabled:hover:bg-transparent"
      >
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span id={`langkah-${n}`} className="text-sm font-semibold">{`${n}. ${title}`}</span>
          <span className="text-xs text-muted">{summary}</span>
          {chips && chips.length > 0 && (
            <span className="flex flex-wrap gap-1">
              {chips.map((k) => (
                <ChapterChip key={k} kod={k} />
              ))}
            </span>
          )}
        </span>
        {reachable && <span className="shrink-0 text-sm font-semibold text-primary">Ubah</span>}
        <ChevronDown className="size-5 shrink-0 text-muted" aria-hidden="true" />
      </button>
    </section>
  )
}
