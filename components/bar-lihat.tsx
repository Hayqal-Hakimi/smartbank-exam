import Link from 'next/link'
import { TAJUK_KUOTA, KUOTA_PERCUMA, ARIA_KUOTA } from '@/lib/kuota'
import { buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'

type Quota = {
  pantasRemaining: number
  setRemaining: number
  pdfRemaining: number | null
  windowLabel?: string
  unlimited?: boolean
}

type Props = {
  onClick: () => void
  loading?: boolean
  sedia: boolean
  nota?: string
  error?: string | null
  akaunHref?: string | null
  quota?: Quota | null
}

export function BarLihat({ onClick, loading = false, sedia, nota, error, akaunHref, quota }: Props) {
  const pantasRemaining = quota?.pantasRemaining ?? KUOTA_PERCUMA.pantas
  const setRemaining = quota?.setRemaining ?? KUOTA_PERCUMA.set
  const pdfRemaining = quota?.pdfRemaining === undefined ? KUOTA_PERCUMA.pdf : quota.pdfRemaining
  const ariaKuota = quota?.unlimited
    ? 'Tanpa had kuota'
    : quota
      ? `Baki kuota: ${pantasRemaining} Pantas, ${setRemaining} set, ${pdfRemaining === null ? 'PDF tanpa had' : `${pdfRemaining} PDF`}`
      : ARIA_KUOTA
  const tajukKuota = quota?.windowLabel
    ? `${ariaKuota} (${quota.windowLabel})`
    : quota
      ? ariaKuota
      : TAJUK_KUOTA
  const label = loading ? 'Menjana...' : 'Lihat soalan'
  const butangMati = !sedia || loading

  return (
    <div className="sticky bottom-[calc(73px+env(safe-area-inset-bottom))] z-10 mt-auto -mx-4 border-t bg-surface px-4 py-3 md:bottom-0 md:-mx-6 md:px-6">
      <div className="flex flex-col gap-1 md:mx-auto md:w-full md:max-w-xl">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onClick}
            disabled={butangMati}
            aria-busy={loading}
            className={cn(buttonVariants(), 'flex-1')}
          >
            {label}
          </button>
          <span
            title={tajukKuota}
            aria-label={ariaKuota}
            className="shrink-0 text-xs leading-tight text-muted tabular-nums"
          >
            {quota?.unlimited ? (
              'Tanpa had'
            ) : (
              <>
                {`${pantasRemaining} Pantas · ${setRemaining} set`}
                <br />
                {pdfRemaining === null ? 'PDF tanpa had' : `${pdfRemaining} PDF`}
              </>
            )}
          </span>
        </div>
        {error && (
          <p role="alert" className="text-xs leading-relaxed font-semibold text-danger">
            {error}
            {akaunHref && (
              <>
                {' '}
                <Link href={akaunHref} className="font-semibold text-primary underline underline-offset-2">
                  Buka halaman Akaun
                </Link>
              </>
            )}
          </p>
        )}
        {!sedia && nota && <p className="text-xs text-muted">{nota}</p>}
      </div>
    </div>
  )
}
