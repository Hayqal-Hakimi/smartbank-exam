'use client'

import { useId, useState } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import { CHAPTERS, countQuestionsByChapter, getChapter, type Tingkatan } from '@/lib/mock-data'
import { cn } from '@/lib/utils'

export function ChapterPicker({
  value,
  onChange,
}: {
  value: string | null
  onChange: (kod: string | null) => void
}) {
  const [open, setOpen] = useState(false)
  const panelId = useId()
  const selected = value ? getChapter(value) : null

  function choose(kod: string | null) {
    onChange(kod)
    setOpen(false)
  }

  return (
    <div className="rounded-lg border bg-surface">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((o) => !o)}
        className="flex min-h-11 w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left transition-colors duration-150 hover:bg-accent"
      >
        <span className="flex min-w-0 items-baseline gap-2">
          <span className="shrink-0 text-xs text-muted">Bab</span>
          <span className="truncate text-sm font-semibold">
            {selected ? `${selected.kod} ${selected.nama}` : 'Semua bab'}
          </span>
        </span>
        <ChevronDown
          aria-hidden="true"
          className={cn('size-5 shrink-0 text-muted transition-transform duration-150', open && 'rotate-180')}
        />
      </button>

      {open && (
        <div id={panelId} className="flex flex-col gap-3 border-t p-2">
          <Option label="Semua bab" count={null} active={value === null} onClick={() => choose(null)} />
          {([4, 5] as Tingkatan[]).map((t) => (
            <section key={t} aria-labelledby={`${panelId}-t${t}`} className="flex flex-col gap-1">
              <h3 id={`${panelId}-t${t}`} className="px-2 text-xs font-semibold text-muted">
                Tingkatan {t}
              </h3>
              <ul className="flex flex-col">
                {CHAPTERS.filter((c) => c.tingkatan === t).map((c) => (
                  <li key={c.kod}>
                    <Option
                      kod={c.kod}
                      label={c.nama}
                      count={countQuestionsByChapter(c.kod)}
                      active={value === c.kod}
                      onClick={() => choose(c.kod)}
                    />
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  )
}

function Option({
  kod,
  label,
  count,
  active,
  onClick,
}: {
  kod?: string
  label: string
  count: number | null
  active: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'flex min-h-11 w-full items-center gap-3 rounded-md px-2 py-2 text-left text-sm transition-colors duration-150',
        active ? 'bg-accent text-primary' : 'hover:bg-surface-2',
      )}
    >
      {kod && <span className="w-12 shrink-0 text-xs font-semibold tabular-nums">{kod}</span>}
      <span className="min-w-0 flex-1 leading-snug">{label}</span>
      {count !== null && (
        <span className={cn('shrink-0 text-xs tabular-nums', active ? 'text-primary' : 'text-muted')}>
          {count} soalan
        </span>
      )}
      <Check aria-hidden="true" className={cn('size-4 shrink-0', active ? 'opacity-100' : 'opacity-0')} />
    </button>
  )
}
