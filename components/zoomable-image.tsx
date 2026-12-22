'use client'

import { useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Maximize2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { buttonVariants } from '@/components/ui/button'
import { zumAwalLebarPenuh } from '@/lib/imej-zum'
import type { PecahanImej } from '@/lib/pecahan-imej'
import 'photoswipe/style.css'

type Size = { w: number; h: number }

export function ZoomableImage({
  src,
  alt,
  className,
  hintClassName,
  pecahan,
}: {
  src: string
  alt: string
  className?: string
  hintClassName?: string
  pecahan?: PecahanImej | null
}) {
  const totalSegmen = pecahan ? pecahan.cuts.length - 1 : 0
  const [segmen, setSegmen] = useState(0)
  const [natural, setNatural] = useState<Size | null>(null)
  const [failed, setFailed] = useState(false)
  const sentuh = useRef<{ id: number; x: number; y: number } | null>(null)
  const abaikanKlik = useRef(false)
  const membuka = useRef(false)
  const tombolRef = useRef<HTMLButtonElement>(null)

  const pecahanAktif = pecahan && totalSegmen > 1 ? pecahan : null
  const mula = pecahanAktif ? pecahanAktif.cuts[segmen] : 0
  const hujung = pecahanAktif ? pecahanAktif.cuts[segmen + 1] : 1

  const pergi = (arah: number) => {
    setSegmen((s) => Math.min(Math.max(s + arah, 0), Math.max(totalSegmen - 1, 0)))
  }

  const bukaPaparan = async () => {
    if (failed || membuka.current) return
    membuka.current = true
    try {
      let saiz = natural ?? (pecahan ? { w: pecahan.w, h: pecahan.h } : null)
      if (!saiz) {
        saiz = await new Promise<Size | null>((resolve) => {
          const probe = new Image()
          probe.onload = () => resolve({ w: probe.naturalWidth, h: probe.naturalHeight })
          probe.onerror = () => resolve(null)
          probe.src = src
        })
      }
      if (!saiz || !(saiz.w > 0) || !(saiz.h > 0)) {
        window.alert('Paparan penuh tidak dapat dibuka. Sila cuba lagi.')
        return
      }

      const [{ default: PhotoSwipeLightbox }, { default: PhotoSwipe }] = await Promise.all([
        import('photoswipe/lightbox'),
        import('photoswipe'),
      ])
      const dialogInduk = tombolRef.current?.closest('dialog[open]')
      const lightbox = new PhotoSwipeLightbox({
        pswpModule: PhotoSwipe,
        initialZoomLevel: (z) =>
          z.elementSize && z.panAreaSize
            ? zumAwalLebarPenuh(z.elementSize.x, z.panAreaSize.x)
            : 1,
        secondaryZoomLevel: 'fit',
        maxZoomLevel: 1,
        bgOpacity: 1,
        appendToEl: dialogInduk instanceof HTMLElement ? dialogInduk : document.body,
      })
      lightbox.loadAndOpen(0, [{ src, width: saiz.w, height: saiz.h, alt }])
    } catch {
      window.alert('Paparan penuh tidak dapat dibuka. Sila cuba lagi.')
    } finally {
      membuka.current = false
    }
  }

  const tombol = (
    <button
      ref={tombolRef}
      type="button"
      onClick={() => {
        if (abaikanKlik.current) {
          abaikanKlik.current = false
          return
        }
        void bukaPaparan()
      }}
      onPointerDown={(event) => {
        if (!pecahanAktif) return
        sentuh.current = { id: event.pointerId, x: event.clientX, y: event.clientY }
      }}
      onPointerUp={(event) => {
        const mulaSentuh = sentuh.current
        sentuh.current = null
        if (!pecahanAktif || !mulaSentuh || mulaSentuh.id !== event.pointerId) return
        const dx = event.clientX - mulaSentuh.x
        const dy = event.clientY - mulaSentuh.y
        if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.5) {
          abaikanKlik.current = true
          pergi(dx < 0 ? 1 : -1)
          window.setTimeout(() => {
            abaikanKlik.current = false
          }, 0)
        }
      }}
      onPointerCancel={() => {
        sentuh.current = null
      }}
      style={pecahanAktif ? { touchAction: 'pan-y' } : undefined}
      className="group relative block w-full cursor-zoom-in rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      aria-label={`${alt} — ketik untuk buka dalam paparan penuh dan zoom`}
    >
      {failed ? (
        <span className="flex min-h-40 items-center justify-center rounded-md bg-surface-2 text-sm text-muted">
          Imej tidak dapat dimuatkan.
        </span>
      ) : pecahanAktif ? (
        <span
          className="relative block w-full overflow-hidden rounded-md"
          style={{ aspectRatio: `${pecahanAktif.w} / ${pecahanAktif.h * (hujung - mula)}` }}
        >
          <img
            src={src}
            alt={alt}
            draggable={false}
            className="pointer-events-none absolute top-0 left-0 block w-full max-w-none select-none"
            style={{ transform: `translateY(-${mula * 100}%)` }}
            onLoad={(event) => {
              const img = event.currentTarget
              setNatural({ w: img.naturalWidth, h: img.naturalHeight })
              setFailed(false)
            }}
            onError={() => setFailed(true)}
          />
        </span>
      ) : (
        <img
          src={src}
          alt={alt}
          className={cn('block', className)}
          onLoad={(event) => {
            const img = event.currentTarget
            setNatural({ w: img.naturalWidth, h: img.naturalHeight })
            setFailed(false)
          }}
          onError={() => setFailed(true)}
        />
      )}
      <span
        className={cn(
          'pointer-events-none absolute top-2 right-2 inline-flex items-center gap-1 rounded-md bg-text/80 px-2 py-1 text-xs font-semibold text-surface shadow-sm',
          hintClassName,
        )}
      >
        <Maximize2 className="size-3.5" aria-hidden="true" />
        Zoom
      </span>
    </button>
  )

  return pecahanAktif ? (
    <div
      className="flex flex-col gap-2"
      onKeyDown={(event) => {
        if (event.key === 'ArrowLeft') {
          event.preventDefault()
          pergi(-1)
        } else if (event.key === 'ArrowRight') {
          event.preventDefault()
          pergi(1)
        }
      }}
    >
      {tombol}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => pergi(-1)}
          disabled={segmen === 0}
          aria-label="Bahagian sebelumnya"
          className={cn(
            buttonVariants({ variant: 'outline', size: 'sm' }),
            'min-h-11 min-w-11 justify-center gap-1 px-2 sm:px-3',
          )}
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
          <span className="hidden sm:inline">Sebelumnya</span>
        </button>
        <span
          className="text-center text-xs font-semibold text-muted tabular-nums"
          aria-live="polite"
          aria-label={`Bahagian ${segmen + 1} daripada ${totalSegmen}`}
        >
          {`Bahagian ${segmen + 1} / ${totalSegmen}`}
        </span>
        <button
          type="button"
          onClick={() => pergi(1)}
          disabled={segmen >= totalSegmen - 1}
          aria-label="Bahagian seterusnya"
          className={cn(
            buttonVariants({ variant: 'outline', size: 'sm' }),
            'min-h-11 min-w-11 justify-center gap-1 px-2 sm:px-3',
          )}
        >
          <span className="hidden sm:inline">Seterusnya</span>
          <ChevronRight className="size-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  ) : (
    tombol
  )
}
