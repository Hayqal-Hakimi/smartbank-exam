'use client'

import { useRef } from 'react'
import { X } from 'lucide-react'
import type { JenisJawapan } from '@/lib/sets'
import { AnswerBadge } from '@/components/shared'
import { Button } from '@/components/ui/button'
import { ZoomableImage } from '@/components/zoomable-image'

type Props = {
  kertas: string
  jenis: 'objektif' | 'subjektif'
  jawapan: Exclude<JenisJawapan, 'tiada'>
  jawapanHuruf?: string | null
  skemaUrl?: string | null
  watermark?: string
}

export function AnswerSheet({ kertas, jenis, jawapan, jawapanHuruf, skemaUrl, watermark }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const label = jawapan === 'ada_skema' ? 'Lihat skema jawapan' : 'Lihat cadangan jawapan'
  const title = jawapan === 'ada_skema' ? 'Skema jawapan' : 'Cadangan jawapan'

  return (
    <>
      <Button className="w-full" onClick={() => ref.current?.showModal()}>
        {label}
      </Button>

      <dialog
        ref={ref}
        aria-labelledby="sheet-title"
        onClick={(e) => {
          if (e.target === e.currentTarget) ref.current?.close()
        }}
        className="fixed inset-x-0 top-auto bottom-0 m-0 mx-auto h-[80dvh] max-h-[80dvh] w-full max-w-md rounded-t-lg border bg-surface p-0 text-text backdrop:bg-text/40 md:inset-0 md:m-auto md:h-[88dvh] md:max-h-[88dvh] md:max-w-3xl md:rounded-lg"
      >
        <div className="flex h-full flex-col">
          <div className="flex items-start justify-between gap-3 border-b p-4">
            <div className="flex min-w-0 flex-col gap-2">
              <div className="flex flex-col">
                <p className="text-xs text-muted">{title}</p>
                <h2 id="sheet-title" className="text-base font-semibold text-balance">
                  {kertas}
                </h2>
              </div>
              <div>
                <AnswerBadge jawapan={jawapan} />
              </div>
            </div>
            <Button variant="outline" size="icon" aria-label="Tutup" onClick={() => ref.current?.close()}>
              <X aria-hidden="true" />
            </Button>
          </div>

          <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-4">
            {jenis === 'objektif' && jawapanHuruf ? (
              <div className="flex flex-col items-center justify-center gap-2 rounded-lg border bg-surface-2 p-6 text-center">
                <span className="text-xs font-semibold uppercase tracking-wide text-muted">Jawapan Objektif</span>
                <span className="text-3xl font-bold text-primary">{jawapanHuruf}</span>
                <p className="text-xs text-muted">Huruf jawapan sahaja (jalan kira tidak disertakan dalam MVP).</p>
              </div>
            ) : skemaUrl ? (
              <ZoomableImage
                src={skemaUrl}
                alt={`Skema jawapan ${kertas}`}
                watermark={watermark}
                className="w-full rounded-md border bg-surface object-contain"
              />
            ) : (
              <p className="text-sm text-muted">Imej skema tidak tersedia untuk paparan ini.</p>
            )}
          </div>

          <div className="flex items-center justify-end gap-3 border-t p-4">
            <Button variant="outline" onClick={() => ref.current?.close()}>
              Tutup
            </Button>
          </div>
        </div>
      </dialog>
    </>
  )
}
