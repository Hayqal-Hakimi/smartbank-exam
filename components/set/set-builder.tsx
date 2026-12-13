'use client'

import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { CHAPTERS, countQuestionsByChapter, type Tingkatan } from '@/lib/mock-data'
import { SET_TYPES, type SetType } from '@/lib/sets'
import { ChapterChip, PageTitle } from '@/components/shared'
import { StepIndicator } from '@/components/set/step-indicator'
import { buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'

const MAX_BAB = 6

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

  const sedia = babDipilih.length > 0 && jenisSet !== null
  const href = sedia ? `/set/hasil?bab=${babDipilih.join(',')}&jenis=${jenisSet}` : '/set'

  return (
    <div className="flex flex-col gap-4">
      <PageTitle title="Set Soalan" description="Pilih 1–6 bab, pilih jenis set, kemudian semak soalan." />
      <StepIndicator current={jenisSet ? 2 : 1} />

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
        className={cn('flex flex-col gap-3 rounded-lg border bg-surface p-3', jenisSet && 'border-primary')}
      >
        <div className="flex items-center justify-between gap-2">
          <h2 id="langkah-2" className="text-sm font-semibold">
            Pilih jenis set
          </h2>
          {babDipilih.length === 0 && <span className="text-xs text-muted">Pilih bab dahulu</span>}
        </div>

        <div
          role="radiogroup"
          aria-label="Jenis set"
          className={cn('flex flex-col gap-2', babDipilih.length === 0 && 'opacity-50')}
        >
          {SET_TYPES.map((s) => (
            <label
              key={s.value}
              className={cn(
                'flex min-h-14 items-center gap-3 rounded-md border bg-surface px-3 py-2 transition-colors duration-150 has-checked:border-primary has-checked:bg-accent has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary',
                babDipilih.length === 0 ? 'cursor-not-allowed' : 'cursor-pointer hover:border-primary',
              )}
            >
              <input
                type="radio"
                name="jenis-set"
                value={s.value}
                checked={jenisSet === s.value}
                disabled={babDipilih.length === 0}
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

        <a
          href={href}
          aria-disabled={!sedia}
          className={cn(buttonVariants(), !sedia && 'pointer-events-none opacity-50')}
        >
          Lihat soalan
        </a>
      </section>
    </div>
  )
}
