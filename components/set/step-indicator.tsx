import { cn } from '@/lib/utils'

export function StepIndicator({ current }: { current: 1 | 2 }) {
  return (
    <ol aria-label={`Langkah ${current} daripada 2`} className="flex items-center gap-2 text-sm font-semibold">
      {([1, 2] as const).map((n) => {
        const active = n === current
        const done = n < current
        return (
          <li
            key={n}
            aria-current={active ? 'step' : undefined}
            className={cn(
              'flex min-h-8 items-center rounded-md border px-3 text-sm',
              active && 'border-primary bg-primary text-primary-fg',
              done && 'border-primary bg-accent text-primary',
              !active && !done && 'border-border bg-surface text-muted',
            )}
          >
            {`Langkah ${n}`}
            {done && <span className="sr-only">, selesai</span>}
          </li>
        )
      })}
    </ol>
  )
}
