'use client'

import { useId, useState } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import { CHAPTERS, QUESTIONS, countQuestionsByChapter, getChapter, type Tingkatan } from '@/lib/mock-data'
import { cn } from '@/lib/utils'

const TINGKATAN: Tingkatan[] = [4, 5]

export function ChapterPicker({
  value,
  onChange,
}: {
  value: string | null
  onChange: (kod: string | null) => void
}) {
  const panelId = useId()
  const [open, setOpen] = useState(false)
  const selected = value ? getChapter(value) : null

  function choose(kod: string | null) {
    onChange(kod)
    setOpen(false)
  }

  return (
    <section className="rounded-lg border bg-surface">
      <h2>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((o) => !o)}
          className="flex min-h-14 w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left transition-colors duration-150 hover:bg-accent"
        >
          <span className="flex min-w-0 flex-col">
            <span className="text-xs text-muted">Bab</span>
            <span className="truncate text-sm font-semibold">
              {selected ? `${selected.kod} ${selected.nama}` : 'Semua bab'}
            </span>
          </span>
          <ChevronDown
            aria-hidden="true"
            className={cn('size-5 shrink-0 text-muted transition-transform duration-150', open && 'rotate-180')}
          />
        </button>
      </h2>

      {open && (
        <div id={panelId} className="flex flex-col gap-3 border-t p-2">
          <Row
            kod={null}
            label="Semua bab"
            count={QUESTIONS.length}
            active={value === null}
            onClick={() => choose(null)}
          />
          {TINGKATAN.map((t) => (
            <div key={t} className="flex flex-col gap-1">
              <p className="px-2 pt-1 text-xs font-semibold text-muted">{`Tingkatan ${t}`}</p>
              {CHAPTERS.filter((c) => c.tingkatan === t).map((c) => (
                <Row
                  key={c.kod}
                  kod={c.kod}
                  label={c.nama}
                  count={countQuestionsByChapter(c.kod)}
                  active={value === c.kod}
                  onClick={() => choose(c.kod)}
                />
              ))}
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

function Row({
  kod,
  label,
  count,
  active,
  onClick,
}: {
  kod: string | null
  label: string
  count: number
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
      {kod && <span className="w-12 shrink-0 text-xs font-semibold whitespace-nowrap tabular-nums">{kod}</span>}
      <span className={cn('min-w-0 flex-1 leading-snug', !kod && 'font-semibold')}>{label}</span>
      <span className={cn('shrink-0 text-xs tabular-nums', active ? 'text-primary' : 'text-muted')}>
        {count} soalan
      </span>
      <Check aria-hidden="true" className={cn('size-4 shrink-0', active ? 'opacity-100' : 'opacity-0')} />
    </button>
  )
}
