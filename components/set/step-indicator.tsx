import { cn } from '@/lib/utils'

const LABELS = ['Bab', 'Jenis set', 'Semak soalan'] as const

export function StepIndicator({ current }: { current: 1 | 2 | 3 }) {
  return (
    <ol aria-label={`Langkah ${current} daripada 3`} className="flex items-center gap-2 text-sm">
      <li className="shrink-0 font-semibold text-muted" aria-hidden="true">
        Langkah
      </li>
      {LABELS.map((label, i) => {
        const n = (i + 1) as 1 | 2 | 3
        const active = n === current
        const done = n < current
        return (
          <li key={label} className="flex items-center gap-2" aria-current={active ? 'step' : undefined}>
            {i > 0 && (
              <span aria-hidden="true" className="text-muted">
                ·
              </span>
            )}
            <span
              className={cn(
                'flex size-8 items-center justify-center rounded-md border text-sm font-semibold tabular-nums',
                active && 'border-primary bg-primary text-primary-fg',
                done && 'border-primary bg-accent text-primary',
                !active && !done && 'border-border bg-surface text-muted',
              )}
            >
              {n}
              <span className="sr-only">{` ${label}${done ? ', selesai' : ''}`}</span>
            </span>
          </li>
        )
      })}
      <li aria-hidden="true" className="min-w-0 truncate text-xs text-muted">
        {LABELS[current - 1]}
      </li>
    </ol>
  )
}
