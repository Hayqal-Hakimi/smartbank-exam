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
  const baseId = useId()
  const [open, setOpen] = useState<Record<Tingkatan, boolean>>(() => {
    const t = value ? getChapter(value)?.tingkatan : undefined
    return { 4: t === 4, 5: t === 5 }
  })

  return (
    <div className="flex flex-col gap-2">
      <Row
        kod={null}
        label="Semua bab"
        count={QUESTIONS.length}
        active={value === null}
        onClick={() => onChange(null)}
      />
      {TINGKATAN.map((t) => {
        const chapters = CHAPTERS.filter((c) => c.tingkatan === t)
        const panelId = `${baseId}-t${t}`
        const isOpen = open[t]
        return (
          <section key={t} className="rounded-lg border bg-surface">
            <h3>
              <button
                type="button"
                aria-expanded={isOpen}
                aria-controls={panelId}
                onClick={() => setOpen((o) => ({ ...o, [t]: !o[t] }))}
                className="flex min-h-11 w-full items-center justify-between gap-3 rounded-lg px-3 text-left text-sm font-semibold transition-colors duration-150 hover:bg-accent"
              >
                {`Tingkatan ${t} (${chapters.length})`}
                <ChevronDown
                  aria-hidden="true"
                  className={cn('size-5 shrink-0 text-muted transition-transform duration-150', isOpen && 'rotate-180')}
                />
              </button>
            </h3>
            {isOpen && (
              <ul id={panelId} className="flex flex-col gap-1 border-t p-2">
                {chapters.map((c) => (
                  <li key={c.kod}>
                    <Row
                      kod={c.kod}
                      label={c.nama}
                      count={countQuestionsByChapter(c.kod)}
                      active={value === c.kod}
                      onClick={() => onChange(c.kod)}
                    />
                  </li>
                ))}
              </ul>
            )}
          </section>
        )
      })}
    </div>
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
        'flex min-h-11 w-full items-center gap-3 rounded-lg border px-3 py-2 text-left text-sm transition-colors duration-150',
        active ? 'border-primary bg-accent text-primary' : 'border-border bg-surface hover:border-primary',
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
