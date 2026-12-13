'use client'

import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { CHAPTERS, countQuestionsByChapter, type Tingkatan } from '@/lib/mock-data'
import { ChapterChip } from '@/components/shared'
import { cn } from '@/lib/utils'

const TINGKATAN: Tingkatan[] = [4, 5]

type Props = {
  dipilih: string[]
  setDipilih: (kod: string[]) => void
  max: number
}

export function ChapterAccordion({ dipilih, setDipilih, max }: Props) {
  const [open, setOpen] = useState(false)

  function toggle(kod: string) {
    if (dipilih.includes(kod)) {
      setDipilih(dipilih.filter((k) => k !== kod))
      return
    }
    if (dipilih.length >= max) return
    setDipilih([...dipilih, kod])
  }

  return (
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
              <span className="text-xs text-muted tabular-nums">{`${dipilih.length}/${max} bab dipilih`}</span>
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
                const penuh = dipilih.length >= max && !checked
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
  )
}
