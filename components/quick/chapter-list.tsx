'use client'

import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { CHAPTERS, countQuestionsByChapter, type Tingkatan } from '@/lib/mock-data'
import { ChapterChip, PageTitle } from '@/components/shared'
import { buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'

const TINGKATAN: Tingkatan[] = [4, 5]
const MIN_BAB = 2
const MAX_BAB = 3

export function ChapterList() {
  const [dipilih, setDipilih] = useState<string[]>([])
  const [open, setOpen] = useState(false)

  function toggle(kod: string) {
    setDipilih((kini) => {
      if (kini.includes(kod)) return kini.filter((k) => k !== kod)
      if (kini.length >= MAX_BAB) return kini
      return [...kini, kod]
    })
  }

  const cukup = dipilih.length >= MIN_BAB
  const href = cukup ? `/pantas?bab=${dipilih.join(',')}` : '/'

  return (
    <div className="flex flex-1 flex-col gap-4">
      <PageTitle title="Soalan Pantas" description="Pilih 2–3 bab, kemudian lihat soalan daripada bab itu." />

      <section aria-labelledby="pilih-bab" className="rounded-lg border bg-surface">
        <h2 id="pilih-bab">
          <button
            type="button"
            aria-expanded={open}
            aria-controls="senarai-bab"
            onClick={() => setOpen((o) => !o)}
            className="flex min-h-14 w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors duration-150 hover:bg-accent"
          >
            <span className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="flex items-baseline justify-between gap-2">
                <span className="text-sm font-semibold">Pilih bab</span>
                <span className="text-xs text-muted tabular-nums">{`${dipilih.length}/${MAX_BAB} bab dipilih`}</span>
              </span>
              {!open && dipilih.length > 0 && (
                <span className="flex flex-wrap gap-1">
                  {dipilih.map((k) => (
                    <ChapterChip key={k} kod={k} />
                  ))}
                </span>
              )}
            </span>
            <ChevronDown
              aria-hidden="true"
              className={cn('size-5 shrink-0 text-muted transition-transform duration-150', open && 'rotate-180')}
            />
          </button>
        </h2>

        {open && (
          <div id="senarai-bab" className="flex flex-col gap-3 border-t p-2">
            {TINGKATAN.map((t) => (
              <fieldset key={t} className="flex flex-col gap-1">
                <legend className="px-2 pb-1 text-xs font-semibold text-muted">{`Tingkatan ${t}`}</legend>
                {CHAPTERS.filter((c) => c.tingkatan === t).map((c) => {
                  const count = countQuestionsByChapter(c.kod)
                  const checked = dipilih.includes(c.kod)
                  const penuh = dipilih.length >= MAX_BAB && !checked
                  const mati = count === 0 || penuh
                  return (
                    <label
                      key={c.kod}
                      className={cn(
                        'flex min-h-11 items-center gap-3 rounded-md px-2 py-2 text-sm transition-colors duration-150 has-focus-visible:outline-2 has-focus-visible:outline-primary',
                        mati ? 'cursor-not-allowed opacity-50' : 'cursor-pointer',
                        checked ? 'bg-accent' : !mati && 'hover:bg-surface-2',
                      )}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={mati}
                        onChange={() => toggle(c.kod)}
                        className="size-5 shrink-0 accent-primary focus-visible:outline-none"
                      />
                      <span className="w-12 shrink-0 text-xs font-semibold whitespace-nowrap tabular-nums">{c.kod}</span>
                      <span className={cn('min-w-0 flex-1 leading-snug', checked && 'text-primary')}>{c.nama}</span>
                      <span className={cn('shrink-0 text-xs tabular-nums', checked ? 'text-primary' : 'text-muted')}>
                        {count} soalan
                      </span>
                    </label>
                  )
                })}
              </fieldset>
            ))}
          </div>
        )}
      </section>

      <div className="sticky bottom-16 z-10 mt-auto -mx-4 flex flex-col gap-1 border-t bg-surface px-4 py-3">
        <a
          href={href}
          aria-disabled={!cukup}
          className={cn(buttonVariants(), 'w-full', !cukup && 'pointer-events-none opacity-50')}
        >
          Lihat soalan
        </a>
        {!cukup && <p className="text-xs text-muted">{`Pilih sekurang-kurangnya ${MIN_BAB} bab.`}</p>}
      </div>
    </div>
  )
}
