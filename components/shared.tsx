import { Info, Lock } from 'lucide-react'
import type { JenisJawapan } from '@/lib/sets'
import { cn } from '@/lib/utils'

export const ANSWER_LABEL: Record<JenisJawapan, string> = {
  ada_skema: 'Ada skema',
  cadangan_sahaja: 'Cadangan jawapan sahaja',
  tiada: 'Tiada skema',
}

const ANSWER_STYLE: Record<JenisJawapan, string> = {
  ada_skema: 'border-ok text-ok',
  cadangan_sahaja: 'border-warn text-warn',
  tiada: 'border-border text-muted',
}

export function AnswerBadge({
  jawapan,
  size = 'sm',
}: {
  jawapan: JenisJawapan
  size?: 'sm' | 'lg'
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-2 rounded-md border bg-surface font-semibold whitespace-nowrap',
        size === 'sm' ? 'h-6 px-2 text-xs' : 'h-10 px-3 text-sm',
        ANSWER_STYLE[jawapan],
      )}
    >
      <span aria-hidden="true" className="size-2 rounded-full bg-current" />
      {ANSWER_LABEL[jawapan]}
    </span>
  )
}

export function ChapterChip({
  kod,
  variant = 'primary',
  className,
}: {
  kod: string
  variant?: 'primary' | 'outline'
  className?: string
}) {
  return (
    <span
      className={cn(
        'inline-flex h-6 shrink-0 items-center rounded-md border px-2 text-xs font-semibold whitespace-nowrap tabular-nums',
        variant === 'primary' ? 'border-primary bg-accent text-primary' : 'border-border bg-surface text-muted',
        className,
      )}
    >
      {kod}
    </span>
  )
}

export function NeutralChip({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex h-6 shrink-0 items-center rounded-md border border-border bg-surface px-2 text-xs whitespace-nowrap text-muted">
      {children}
    </span>
  )
}

export function QuestionImagePlaceholder({
  className,
  label = 'imej soalan',
}: {
  className?: string
  label?: string
}) {
  return (
    <div
      role="img"
      aria-label={`Pemegang tempat ${label}`}
      className={cn(
        'flex aspect-[3/4] items-center justify-center rounded-md border border-dashed border-border bg-surface-2 p-1 text-center text-xs text-muted',
        className,
      )}
    >
      {label}
    </div>
  )
}

export function DemoNote({ children = 'demo sahaja', className }: { children?: React.ReactNode; className?: string }) {
  return (
    <p className={cn('flex items-center gap-1 text-xs text-muted', className)}>
      <Info className="size-3" aria-hidden="true" />
      {children}
    </p>
  )
}

export function LockNote({ children = 'MAX sahaja', className }: { children?: React.ReactNode; className?: string }) {
  return (
    <p className={cn('flex items-center gap-1 text-xs font-semibold text-muted', className)}>
      <Lock className="size-3" aria-hidden="true" />
      {children}
    </p>
  )
}

export function PageTitle({
  title,
  description,
  titleClassName,
}: {
  title: string
  description?: string
  titleClassName?: string
}) {
  return (
    <div className="flex flex-col gap-1">
      <h1 className={cn('text-xl font-semibold text-balance', titleClassName)}>{title}</h1>
      {description && <p className="text-sm leading-relaxed text-muted text-pretty">{description}</p>}
    </div>
  )
}

export function SectionHeading({ children, aside }: { children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <h2 className="text-sm font-semibold">{children}</h2>
      {aside}
    </div>
  )
}
