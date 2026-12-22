'use client'

import { LockNote } from '@/components/shared'

type Props = {
  years: number[]
  states: string[]
  tahun: number | null
  negeri: string | null
  onTahunChange: (tahun: number | null) => void
  onNegeriChange: (negeri: string | null) => void
  unlocked: boolean
}

export function FilterRm10({
  years,
  states,
  tahun,
  negeri,
  onTahunChange,
  onNegeriChange,
  unlocked,
}: Props) {
  if (!unlocked) {
    return (
      <section aria-labelledby="tapis-rm10" className="flex flex-col gap-1 rounded-lg border bg-surface p-3">
        <h2 id="tapis-rm10" className="text-sm font-semibold">
          Tapis tahun & negeri
        </h2>
        <LockNote>RM10 sahaja</LockNote>
        <p className="text-xs leading-relaxed text-muted">Tapis tahun &amp; negeri dibuka untuk pelan RM10.</p>
      </section>
    )
  }

  const tahunTersusun = [...years].sort((a, b) => a - b)
  const negeriTersusun = [...states].sort((a, b) => a.localeCompare(b, 'ms'))

  return (
    <section aria-labelledby="tapis-rm10" className="flex flex-col gap-3 rounded-lg border bg-surface p-3">
      <h2 id="tapis-rm10" className="text-sm font-semibold">
        Tapis tahun &amp; negeri
      </h2>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1">
          <label htmlFor="tapis-tahun" className="text-xs font-semibold text-muted">
            Tahun
          </label>
          <select
            id="tapis-tahun"
            value={tahun ?? ''}
            onChange={(e) => onTahunChange(e.target.value === '' ? null : Number(e.target.value))}
            className="min-h-11 rounded-md border border-border bg-surface px-3 text-sm text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <option value="">Semua tahun</option>
            {tahunTersusun.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="tapis-negeri" className="text-xs font-semibold text-muted">
            Negeri
          </label>
          <select
            id="tapis-negeri"
            value={negeri ?? ''}
            onChange={(e) => onNegeriChange(e.target.value === '' ? null : e.target.value)}
            className="min-h-11 rounded-md border border-border bg-surface px-3 text-sm text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <option value="">Semua negeri</option>
            {negeriTersusun.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
      </div>
    </section>
  )
}
