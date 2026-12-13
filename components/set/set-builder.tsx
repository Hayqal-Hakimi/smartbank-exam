'use client'

import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { CHAPTERS, QUESTIONS, countQuestionsByChapter, type Question, type Tingkatan } from '@/lib/mock-data'
import { ChapterChip, DemoNote, LockNote, PageTitle } from '@/components/shared'
import { StepIndicator } from '@/components/set/step-indicator'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

const MAX_BAB = 6

export type SetType = 'subjektif' | 'campur' | 'objektif'

const SET_TYPES: { value: SetType; nama: string; butiran: string; ringkas: string }[] = [
  { value: 'subjektif', nama: 'Subjektif', butiran: '100 markah', ringkas: '100 markah' },
  { value: 'campur', nama: 'Campur', butiran: '100 markah, objektif maks. 20', ringkas: '100 markah' },
  { value: 'objektif', nama: 'Objektif', butiran: '40 soalan', ringkas: '40 soalan' },
]

function buildPool(bab: string[], jenis: SetType): Question[] {
  return QUESTIONS.filter((q) => bab.includes(q.babUtama) && (jenis === 'campur' || q.jenis === jenis))
}

export function SetBuilder() {
  const [babDipilih, setBabDipilih] = useState<string[]>([])
  const [babOpen, setBabOpen] = useState(false)
  const [jenisSet, setJenisSet] = useState<SetType | null>(null)
  const [maxError, setMaxError] = useState(false)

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

  const step: 1 | 2 = babDipilih.length > 0 ? 2 : 1
  const jenis = SET_TYPES.find((s) => s.value === jenisSet)
  const pool = jenisSet ? buildPool(babDipilih, jenisSet) : []
  const ready = jenis && pool.length > 0

  return (
    <div className="flex flex-col gap-4">
      <PageTitle title="Set Soalan" description="Pilih bab, kemudian pilih jenis set." />
      <StepIndicator current={step} />

      <section aria-labelledby="langkah-1" className="rounded-lg border bg-surface">
        <h2 id="langkah-1">
          <button
            type="button"
            aria-expanded={babOpen}
            aria-controls="senarai-bab"
            onClick={() => setBabOpen((o) => !o)}
            className="flex min-h-14 w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors duration-150 hover:bg-accent"
          >
            <span className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="flex items-baseline justify-between gap-2">
                <span className="text-sm font-semibold">Pilih bab</span>
                <span className="text-xs text-muted tabular-nums">{`${babDipilih.length}/${MAX_BAB} bab dipilih`}</span>
              </span>
              {!babOpen && babDipilih.length > 0 && (
                <span className="flex flex-wrap gap-1">
                  {babDipilih.map((k) => (
                    <ChapterChip key={k} kod={k} />
                  ))}
                </span>
              )}
            </span>
            <ChevronDown
              aria-hidden="true"
              className={cn('size-5 shrink-0 text-muted transition-transform duration-150', babOpen && 'rotate-180')}
            />
          </button>
        </h2>

        {babOpen && (
          <div id="senarai-bab" className="flex flex-col gap-3 border-t p-2">
            {maxError && (
              <p role="alert" className="rounded-md border border-warn px-3 py-2 text-sm font-semibold text-warn">
                Maksimum 6 bab
              </p>
            )}
            {([4, 5] as Tingkatan[]).map((t) => (
              <fieldset key={t} className="flex flex-col gap-1">
                <legend className="px-2 pb-1 text-xs font-semibold text-muted">Tingkatan {t}</legend>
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
          </div>
        )}
      </section>

      <section
        aria-labelledby="langkah-2"
        className={cn('flex flex-col gap-3 rounded-lg border bg-surface p-3', step === 2 && 'border-primary')}
      >
        <div className="flex items-center justify-between gap-2">
          <h2 id="langkah-2" className="text-sm font-semibold">
            Pilih jenis set
          </h2>
          {step === 1 && <span className="text-xs text-muted">Pilih bab dahulu</span>}
        </div>

        <div
          role="radiogroup"
          aria-label="Jenis set"
          className={cn('flex flex-col gap-2', step === 1 && 'opacity-50')}
        >
          {SET_TYPES.map((s) => (
            <label
              key={s.value}
              className={cn(
                'flex min-h-14 items-center gap-3 rounded-md border bg-surface px-3 py-2 transition-colors duration-150 has-checked:border-primary has-checked:bg-accent has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary',
                step === 1 ? 'cursor-not-allowed' : 'cursor-pointer hover:border-primary',
              )}
            >
              <input
                type="radio"
                name="jenis-set"
                value={s.value}
                checked={jenisSet === s.value}
                disabled={step === 1}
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

        {step === 2 && jenis && pool.length === 0 && (
          <p className="text-sm text-muted">Tiada soalan {jenis.nama.toLowerCase()} dalam bab dipilih. Pilih jenis lain.</p>
        )}

        {step === 2 && ready && (
          <>
            <p className="rounded-md bg-surface-2 px-3 py-3 text-sm font-semibold" aria-live="polite">
              {`${babDipilih.length} bab · ${jenis.nama} · ${jenis.ringkas}`}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <Button disabled>Jana PDF</Button>
              <Button variant="outline" disabled>
                Simpan set
              </Button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <DemoNote />
              <LockNote>RM10</LockNote>
            </div>
          </>
        )}
      </section>
    </div>
  )
}
