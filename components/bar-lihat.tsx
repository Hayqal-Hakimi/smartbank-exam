import { TAJUK_KUOTA, KUOTA_PERCUMA, ARIA_KUOTA } from '@/lib/kuota'
import { buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'

type Props = {
  href: string
  sedia: boolean
  nota?: string
}

export function BarLihat({ href, sedia, nota }: Props) {
  return (
    <div className="sticky bottom-16 z-10 mt-auto -mx-4 flex flex-col gap-1 border-t bg-surface px-4 py-3">
      <div className="flex items-center gap-3">
        <a
          href={href}
          aria-disabled={!sedia}
          className={cn(buttonVariants(), 'flex-1', !sedia && 'pointer-events-none opacity-50')}
        >
          Lihat soalan
        </a>
        <span
          title={TAJUK_KUOTA}
          aria-label={ARIA_KUOTA}
          className="shrink-0 text-xs leading-tight text-muted tabular-nums"
        >
          {`${KUOTA_PERCUMA.set} set`}
          <br />
          {`${KUOTA_PERCUMA.pdf} PDF`}
        </span>
      </div>
      {!sedia && nota && <p className="text-xs text-muted">{nota}</p>}
    </div>
  )
}
