'use client'

import { cn } from '@/lib/utils'

export type JenisOpsyen = { value: string; nama: string; butiran?: string }

type Props = {
  tajuk: string
  opsyen: JenisOpsyen[]
  nilai: string | null
  onPilih: (value: string) => void
  disabled?: boolean
  nota?: string
}

export function JenisPicker({ tajuk, opsyen, nilai, onPilih, disabled = false, nota }: Props) {
  return (
    <section
      aria-labelledby="pilih-jenis"
      className={cn('flex flex-col gap-3 rounded-lg border bg-surface p-3', nilai && 'border-primary')}
    >
      <div className="flex items-center justify-between gap-2">
        <h2 id="pilih-jenis" className="text-sm font-semibold">
          {tajuk}
        </h2>
        {nota && <span className="text-xs text-muted">{nota}</span>}
      </div>

      <div role="radiogroup" aria-label={tajuk} className={cn('flex flex-col gap-2', disabled && 'opacity-50')}>
        {opsyen.map((o) => (
          <label
            key={o.value}
            className={cn(
              'flex min-h-14 items-center gap-3 rounded-md border bg-surface px-3 py-2 transition-[color,background-color,border-color,transform] duration-150 has-checked:border-primary has-checked:bg-accent has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary motion-safe:active:scale-[0.99] motion-reduce:transition-none',
              disabled ? 'cursor-not-allowed' : 'cursor-pointer hover:border-primary',
            )}
          >
            <input
              type="radio"
              name="jenis"
              value={o.value}
              checked={nilai === o.value}
              disabled={disabled}
              onChange={() => onPilih(o.value)}
              className="size-5 shrink-0 accent-primary focus-visible:outline-none"
            />
            <span className="flex flex-1 flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-2">
              <span className="text-sm font-semibold">{o.nama}</span>
              {o.butiran && <span className="text-xs text-muted">{o.butiran}</span>}
            </span>
          </label>
        ))}
      </div>
    </section>
  )
}
