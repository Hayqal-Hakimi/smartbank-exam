'use client'

import { RefreshCw, Trash2 } from 'lucide-react'
import type { Question } from '@/lib/mock-data'
import { AnswerBadge, ChapterChip, DemoNote, LockNote, QuestionImagePlaceholder } from '@/components/shared'
import { Button } from '@/components/ui/button'

export type Unit = { key: string; poolIndex: number; round: number }

function resolve(unit: Unit, pool: Question[]) {
  const q = pool[unit.poolIndex % pool.length]
  return { q, halaman: q.halaman + unit.round * 2, markah: q.markah ?? 1 }
}

export function ReviewList({
  units,
  pool,
  onChange,
}: {
  units: Unit[]
  pool: Question[]
  onChange: (units: Unit[]) => void
}) {
  const resolved = units.map((u) => ({ unit: u, ...resolve(u, pool) }))
  const totalMarkah = resolved.reduce((sum, r) => sum + r.markah, 0)
  const tiada = resolved.filter((r) => r.q.jawapan === 'tiada')

  function remove(key: string) {
    onChange(units.filter((u) => u.key !== key))
  }

  function swap(key: string) {
    onChange(
      units.map((u) =>
        u.key === key
          ? { ...u, poolIndex: (u.poolIndex + 1) % pool.length, round: u.poolIndex + 1 >= pool.length ? u.round + 1 : u.round }
          : u,
      ),
    )
  }

  return (
    <section aria-labelledby="langkah-3" className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3 rounded-lg border border-primary bg-surface px-3 py-2">
        <h2 id="langkah-3" className="text-sm font-semibold">
          3. Semak soalan
        </h2>
        <p aria-live="polite" className="text-sm font-semibold tabular-nums">
          {`${resolved.length} unit · ${totalMarkah} markah`}
        </p>
      </div>

      {resolved.length === 0 ? (
        <p className="rounded-lg border border-dashed bg-surface p-4 text-center text-sm text-muted">
          Semua unit telah dibuang. Kembali ke langkah 2 untuk jana semula.
        </p>
      ) : (
        <ol className="flex flex-col gap-3">
          {resolved.map(({ unit, q, halaman, markah }, i) => (
            <li key={unit.key} className="flex flex-col gap-3 rounded-lg border bg-surface p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold tabular-nums">{`Unit ${i + 1}`}</span>
                <span className="text-sm font-semibold tabular-nums">{`${markah} markah`}</span>
              </div>
              <QuestionImagePlaceholder label={`imej crop · hlm ${halaman}`} className="w-full" />
              <div className="flex flex-col gap-2">
                <p className="truncate text-sm">{q.kertas}</p>
                <div className="flex flex-wrap items-center gap-2">
                  <ChapterChip kod={q.babUtama} />
                  <span className="text-xs font-semibold capitalize">{q.jenis}</span>
                  <AnswerBadge jawapan={q.jawapan} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Button variant="outline" onClick={() => remove(unit.key)} aria-label={`Buang unit ${i + 1}`}>
                  <Trash2 aria-hidden="true" />
                  Buang
                </Button>
                <Button
                  variant="outline"
                  onClick={() => swap(unit.key)}
                  disabled={pool.length < 2}
                  aria-label={`Tukar soalan unit ${i + 1}`}
                >
                  <RefreshCw aria-hidden="true" />
                  Tukar soalan
                </Button>
              </div>
            </li>
          ))}
        </ol>
      )}

      <section aria-labelledby="tiada-skema" className="flex flex-col gap-2 rounded-lg border bg-surface p-3">
        <div className="flex items-center justify-between gap-2">
          <h3 id="tiada-skema" className="text-sm font-semibold">{`${tiada.length} unit tiada skema`}</h3>
          <AnswerBadge jawapan="tiada" />
        </div>
        {tiada.length > 0 ? (
          <ul className="flex flex-col divide-y">
            {tiada.map(({ unit, q, halaman }) => (
              <li key={unit.key} className="flex min-h-11 items-center gap-2 text-sm">
                <ChapterChip kod={q.babUtama} variant="outline" />
                <span className="min-w-0 flex-1 truncate">{q.kertas}</span>
                <span className="shrink-0 text-xs text-muted tabular-nums">{`hlm ${halaman}`}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">Semua unit ada skema atau cadangan jawapan.</p>
        )}
      </section>

      <div className="flex flex-col gap-2 rounded-lg border bg-surface p-3">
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
      </div>
    </section>
  )
}
