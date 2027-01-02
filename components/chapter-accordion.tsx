'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { CHAPTERS, CHAPTER_GROUPS } from '@/lib/chapters'
import { searchChapterKeywords } from '@/lib/kamus'
import { ChapterChip } from '@/components/shared'
import { cn } from '@/lib/utils'

const NOTIS_CALON = 'Kata kunci tiada dalam kamus bab. Ia direkod sebagai calon baharu.'

type Props = {
  dipilih: string[]
  setDipilih: (kod: string[]) => void
  max: number
  counts: Record<string, number>
  bakiPeribadi?: boolean
}

export function ChapterAccordion({ dipilih, setDipilih, max, counts, bakiPeribadi }: Props) {
  const [open, setOpen] = useState(false)
  const [render, setRender] = useState(false)
  const [query, setQuery] = useState('')
  const [notisCalon, setNotisCalon] = useState<string | null>(null)
  const dihantarRef = useRef<Set<string>>(new Set())

  const carian = searchChapterKeywords(query)

  useEffect(() => {
    if (open || !render) return
    const ms = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 140
    const timer = window.setTimeout(() => setRender(false), ms)
    return () => window.clearTimeout(timer)
  }, [open, render])

  const hantarCalon = useCallback(async (term: string) => {
    if (!term || dihantarRef.current.has(term)) return
    dihantarRef.current.add(term)
    try {
      const res = await fetch('/api/keywords/candidate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ term }),
      })
      if (!res.ok) return
      const data = (await res.json().catch(() => null)) as { recorded?: boolean } | null
      if (data?.recorded) setNotisCalon(NOTIS_CALON)
    } catch {
      // Abaikan ralat rangkaian bagi rekod calon kata kunci.
    }
  }, [])

  useEffect(() => {
    if (!carian.isUnknown) return
    const term = carian.query
    const timer = window.setTimeout(() => void hantarCalon(term), 800)
    return () => window.clearTimeout(timer)
  }, [carian.isUnknown, carian.query, hantarCalon])

  function toggle(kod: string) {
    if (dipilih.includes(kod)) {
      setDipilih(dipilih.filter((k) => k !== kod))
      return
    }
    if (dipilih.length >= max) return
    setDipilih([...dipilih, kod])
  }

  function pilihDariCarian(kod: string) {
    toggle(kod)
    setOpen(true)
  }

  return (
    <section aria-labelledby="pilih-bab" className="rounded-lg border bg-surface">
      <h2 id="pilih-bab">
        <button
          type="button"
          aria-expanded={open}
          aria-controls="senarai-bab"
          onClick={() => {
            if (!open) setRender(true)
            setOpen((o) => !o)
          }}
          className="flex min-h-14 w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition-[color,background-color,transform] duration-150 hover:bg-accent motion-safe:active:scale-[0.99] motion-reduce:transition-none"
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
            className={cn(
              'size-5 shrink-0 text-muted transition-transform duration-150 motion-reduce:transition-none',
              open && 'rotate-180',
            )}
          />
        </button>
      </h2>

      {render && (
        <div
          id="senarai-bab"
          data-state={open ? 'buka' : 'tutup'}
          aria-hidden={!open}
          inert={!open}
          className={cn(
            'flex flex-col gap-3 border-t p-2',
            open ? 'motion-accordion-masuk' : 'motion-accordion-keluar',
          )}
        >
          <div className="flex flex-col gap-2 px-1 pt-1">
            <label htmlFor="cari-kata-kunci" className="text-xs font-semibold text-muted">
              Carian kata kunci kamus bab
            </label>
            <input
              id="cari-kata-kunci"
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setNotisCalon(null)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && carian.isUnknown) {
                  e.preventDefault()
                  void hantarCalon(carian.query)
                }
              }}
              placeholder="Cari kata kunci bab (cth. matriks, kuadratik)..."
              autoComplete="off"
              className="min-h-11 w-full rounded-md border border-border bg-surface px-3 text-sm text-text placeholder:text-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            />

            {carian.matches.length > 0 && (
              <div className="flex flex-wrap gap-2" aria-live="polite">
                {carian.matches.map((m) => {
                  const checked = dipilih.includes(m.kod)
                  const penuh = dipilih.length >= max && !checked
                  return (
                    <button
                      key={m.kod}
                      type="button"
                      onClick={() => pilihDariCarian(m.kod)}
                      disabled={penuh}
                      aria-pressed={checked}
                      title={m.matchedTerms.join(', ')}
                      className={cn(
                        'inline-flex min-h-11 items-center gap-2 rounded-md border px-3 py-2 text-left text-xs transition-[color,background-color,border-color,transform] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-safe:active:scale-[0.98] motion-reduce:transition-none disabled:cursor-not-allowed disabled:opacity-50',
                        checked ? 'border-primary bg-accent text-primary' : 'border-border bg-surface text-text hover:border-primary',
                      )}
                    >
                      <span className="shrink-0 font-semibold whitespace-nowrap tabular-nums">{m.kod}</span>
                      <span className="min-w-0 max-w-56 truncate">{m.nama}</span>
                    </button>
                  )
                })}
              </div>
            )}

            {notisCalon && (
              <p role="status" aria-live="polite" className="text-xs leading-relaxed text-muted">
                {notisCalon}
              </p>
            )}
          </div>

          {CHAPTER_GROUPS.map((g) => (
            <fieldset key={g.tahap} className="flex flex-col gap-1">
              <legend className="px-2 pb-1 text-xs font-semibold text-muted">{g.label}</legend>
              {CHAPTERS.filter((c) => c.tahap === g.tahap).map((c) => {
                const count = counts[c.kod] ?? 0
                const checked = dipilih.includes(c.kod)
                const penuh = dipilih.length >= max && !checked
                const mati = count === 0 || penuh
                return (
                  <label
                    key={c.kod}
                    className={cn(
                      'flex min-h-11 items-center gap-3 rounded-md px-2 py-2 text-sm transition-[color,background-color,transform] duration-150 has-focus-visible:outline-2 has-focus-visible:outline-primary motion-safe:active:scale-[0.99] motion-reduce:transition-none',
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
                      {`${count} ${bakiPeribadi ? 'baki' : 'soalan'}`}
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
