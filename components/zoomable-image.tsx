'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Maximize2, RotateCcw, X, ZoomIn, ZoomOut } from 'lucide-react'
import { cn } from '@/lib/utils'
import { buttonVariants } from '@/components/ui/button'
import type { PecahanImej } from '@/lib/pecahan-imej'

const MIN_SCALE = 1
const MAX_SCALE = 4
const ZOOM_STEP = 0.5
const DOUBLE_TAP_SCALE = 2.5
const DOUBLE_TAP_MS = 320

type Point = { x: number; y: number }
type Size = { w: number; h: number }

function clampScale(value: number) {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, value))
}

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
  const sentuh = useRef<{ id: number; x: number; y: number } | null>(null)
  const abaikanKlik = useRef(false)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const pointers = useRef(new Map<number, Point>())
  const pinch = useRef<{ dist: number; scale: number; mid: Point; pos: Point } | null>(null)
  const pan = useRef<{ pointerId: number; start: Point; pos: Point; moved: boolean } | null>(null)
  const lastTap = useRef(0)
  const scaleRef = useRef(1)
  const posRef = useRef<Point>({ x: 0, y: 0 })
  const fitRef = useRef<Size | null>(null)
  const boxRef = useRef<Size | null>(null)

  const [open, setOpen] = useState(false)
  const [scale, setScale] = useState(1)
  const [pos, setPos] = useState<Point>({ x: 0, y: 0 })
  const [natural, setNatural] = useState<Size | null>(null)
  const [box, setBox] = useState<Size | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [failed, setFailed] = useState(false)

  const fit =
    natural && box
      ? (() => {
          const ratio = Math.min(box.w / natural.w, box.h / natural.h)
          return { w: natural.w * ratio, h: natural.h * ratio }
        })()
      : null

  const clampPos = useCallback((nextScale: number, x: number, y: number): Point => {
    const fitSize = fitRef.current
    const stage = boxRef.current
    if (!fitSize || !stage) return { x: 0, y: 0 }
    const maxX = Math.max(0, (fitSize.w * nextScale - stage.w) / 2)
    const maxY = Math.max(0, (fitSize.h * nextScale - stage.h) / 2)
    return {
      x: Math.min(maxX, Math.max(-maxX, x)),
      y: Math.min(maxY, Math.max(-maxY, y)),
    }
  }, [])

  const apply = useCallback((nextScale: number, nextPos: Point) => {
    scaleRef.current = nextScale
    posRef.current = nextPos
    setScale(nextScale)
    setPos(nextPos)
  }, [])

  // Titik `anchor` relatif kepada pusat pentas (px). Lalai = pusat (0,0).
  const zoomTo = useCallback(
    (targetScale: number, clientX?: number, clientY?: number) => {
      const stage = stageRef.current
      if (!stage) return
      const nextScale = clampScale(targetScale)
      const rect = stage.getBoundingClientRect()
      const anchor =
        clientX === undefined || clientY === undefined
          ? { x: 0, y: 0 }
          : { x: clientX - (rect.left + rect.width / 2), y: clientY - (rect.top + rect.height / 2) }
      const currentScale = scaleRef.current
      const currentPos = posRef.current
      const content = {
        x: (anchor.x - currentPos.x) / currentScale,
        y: (anchor.y - currentPos.y) / currentScale,
      }
      const nextPos = clampPos(nextScale, anchor.x - content.x * nextScale, anchor.y - content.y * nextScale)
      apply(nextScale, nextPos)
    },
    [apply, clampPos],
  )

  const resetView = useCallback(() => {
    pointers.current.clear()
    pinch.current = null
    pan.current = null
    lastTap.current = 0
    apply(1, { x: 0, y: 0 })
  }, [apply])

  const openDialog = () => {
    resetView()
    setFailed(false)
    dialogRef.current?.showModal()
    setOpen(true)
  }

  const closeDialog = () => dialogRef.current?.close()

  useEffect(() => {
    setSegmen(0)
  }, [src])

  useEffect(() => {
    fitRef.current = fit
    if (fit) {
      const next = clampPos(scaleRef.current, posRef.current.x, posRef.current.y)
      if (next.x !== posRef.current.x || next.y !== posRef.current.y) apply(scaleRef.current, next)
    }
  }, [fit, clampPos, apply])

  useEffect(() => {
    if (!open) return
    const stage = stageRef.current
    if (!stage) return
    const measure = () => {
      const rect = stage.getBoundingClientRect()
      if (!rect.width || !rect.height) return
      boxRef.current = { w: rect.width, h: rect.height }
      setBox({ w: rect.width, h: rect.height })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(stage)
    return () => observer.disconnect()
  }, [open])

  useEffect(() => {
    if (!open) return
    const stage = stageRef.current
    if (!stage) return
    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      const factor = event.deltaY < 0 ? 1.15 : 1 / 1.15
      zoomTo(scaleRef.current * factor, event.clientX, event.clientY)
    }
    stage.addEventListener('wheel', onWheel, { passive: false })
    return () => stage.removeEventListener('wheel', onWheel)
  }, [open, zoomTo])

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!fitRef.current) return
    event.currentTarget.setPointerCapture(event.pointerId)
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })

    if (pointers.current.size === 1) {
      pan.current = {
        pointerId: event.pointerId,
        start: { x: event.clientX, y: event.clientY },
        pos: posRef.current,
        moved: false,
      }
      pinch.current = null
    } else if (pointers.current.size === 2) {
      const stage = stageRef.current
      if (!stage) return
      const [a, b] = [...pointers.current.values()]
      const rect = stage.getBoundingClientRect()
      pan.current = null
      pinch.current = {
        dist: Math.hypot(a.x - b.x, a.y - b.y) || 1,
        scale: scaleRef.current,
        pos: posRef.current,
        mid: {
          x: (a.x + b.x) / 2 - (rect.left + rect.width / 2),
          y: (a.y + b.y) / 2 - (rect.top + rect.height / 2),
        },
      }
    }
  }

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(event.pointerId)) return
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })

    if (pointers.current.size >= 2 && pinch.current) {
      const stage = stageRef.current
      if (!stage) return
      const [a, b] = [...pointers.current.values()]
      const rect = stage.getBoundingClientRect()
      const start = pinch.current
      const dist = Math.hypot(a.x - b.x, a.y - b.y) || 1
      const nextScale = clampScale(start.scale * (dist / start.dist))
      const mid = {
        x: (a.x + b.x) / 2 - (rect.left + rect.width / 2),
        y: (a.y + b.y) / 2 - (rect.top + rect.height / 2),
      }
      const content = {
        x: (start.mid.x - start.pos.x) / start.scale,
        y: (start.mid.y - start.pos.y) / start.scale,
      }
      apply(nextScale, clampPos(nextScale, mid.x - content.x * nextScale, mid.y - content.y * nextScale))
    } else if (pointers.current.size === 1 && pan.current && pan.current.pointerId === event.pointerId) {
      const dx = event.clientX - pan.current.start.x
      const dy = event.clientY - pan.current.start.y
      if (Math.abs(dx) > 6 || Math.abs(dy) > 6) pan.current.moved = true
      if (scaleRef.current > 1) {
        apply(scaleRef.current, clampPos(scaleRef.current, pan.current.pos.x + dx, pan.current.pos.y + dy))
      }
    }
  }

  const onPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(event.pointerId)) return
    pointers.current.delete(event.pointerId)

    if (
      event.pointerType === 'touch' &&
      pointers.current.size === 0 &&
      pan.current?.pointerId === event.pointerId &&
      !pan.current.moved
    ) {
      const now = Date.now()
      if (now - lastTap.current < DOUBLE_TAP_MS) {
        lastTap.current = 0
        zoomTo(scaleRef.current > 1.2 ? 1 : DOUBLE_TAP_SCALE, event.clientX, event.clientY)
      } else {
        lastTap.current = now
      }
    }

    if (pointers.current.size === 0) {
      pan.current = null
      pinch.current = null
    } else if (pointers.current.size === 1) {
      const [entry] = [...pointers.current.entries()]
      pan.current = {
        pointerId: entry[0],
        start: entry[1],
        pos: posRef.current,
        moved: true,
      }
      pinch.current = null
    }
  }

  const zoomed = scale !== 1 || pos.x !== 0 || pos.y !== 0

  const pecahanAktif = pecahan && totalSegmen > 1 ? pecahan : null
  const mula = pecahanAktif ? pecahanAktif.cuts[segmen] : 0
  const hujung = pecahanAktif ? pecahanAktif.cuts[segmen + 1] : 1
  const pergi = (arah: number) => {
    setSegmen((s) => Math.min(Math.max(s + arah, 0), Math.max(totalSegmen - 1, 0)))
  }

  const tombol = (
    <button
      type="button"
      onClick={() => {
        if (abaikanKlik.current) {
          abaikanKlik.current = false
          return
        }
        openDialog()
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
              setLoaded(true)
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
            setLoaded(true)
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

  return (
    <>
      {pecahanAktif ? (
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
      )}

      <dialog
        ref={dialogRef}
        aria-label={`${alt} — paparan penuh`}
        onClose={() => {
          setOpen(false)
          resetView()
        }}
        onKeyDown={(event) => {
          if (event.key === '+' || event.key === '=') zoomTo(scaleRef.current + ZOOM_STEP)
          else if (event.key === '-') zoomTo(scaleRef.current - ZOOM_STEP)
          else if (event.key === '0') resetView()
        }}
        className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none bg-neutral-950 p-0 text-white backdrop:bg-black/70"
      >
        <div className="flex h-full flex-col">
          <div className="flex items-center justify-between gap-2 p-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
            <p className="min-w-0 truncate px-2 text-xs font-medium text-white/70">{alt}</p>
            <button
              type="button"
              onClick={closeDialog}
              aria-label="Tutup paparan penuh"
              className="inline-flex size-11 shrink-0 items-center justify-center rounded-md text-white transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white"
            >
              <X className="size-6" aria-hidden="true" />
            </button>
          </div>

          <div
            ref={stageRef}
            className="relative flex-1 touch-none overflow-hidden overscroll-none select-none"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
          >
            {(!loaded || !fit) && !failed && (
              <p className="absolute inset-0 flex items-center justify-center text-sm text-white/70">
                Memuatkan imej…
              </p>
            )}
            {failed && (
              <p className="absolute inset-0 flex items-center justify-center text-sm text-white/70">
                Imej tidak dapat dimuatkan.
              </p>
            )}
            {!failed && (
              <img
                src={src}
                alt={alt}
                draggable={false}
                onLoad={(event) => {
                  const img = event.currentTarget
                  setNatural({ w: img.naturalWidth, h: img.naturalHeight })
                  setLoaded(true)
                }}
                onError={() => setFailed(true)}
                className={cn(
                  'pointer-events-none absolute top-1/2 left-1/2 max-w-none select-none',
                  (!loaded || !fit) && 'opacity-0',
                )}
                style={
                  fit
                    ? {
                        width: fit.w,
                        height: fit.h,
                        transform: `translate(-50%, -50%) translate(${pos.x}px, ${pos.y}px) scale(${scale})`,
                      }
                    : { width: 1, height: 1, opacity: 0 }
                }
              />
            )}
            {loaded && !failed && !zoomed && (
              <p className="pointer-events-none absolute inset-x-0 bottom-3 text-center text-xs text-white/60">
                Cubit atau ketik dua kali untuk zoom
              </p>
            )}
          </div>

          <div className="flex items-center justify-center gap-2 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            <button
              type="button"
              onClick={() => zoomTo(scaleRef.current - ZOOM_STEP)}
              disabled={scale <= MIN_SCALE}
              aria-label="Zum keluar"
              className="inline-flex size-11 items-center justify-center rounded-md border border-white/25 text-white transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white disabled:opacity-40"
            >
              <ZoomOut className="size-5" aria-hidden="true" />
            </button>
            <span className="min-w-14 text-center text-sm font-semibold tabular-nums">
              {Math.round(scale * 100)}%
            </span>
            <button
              type="button"
              onClick={() => zoomTo(scaleRef.current + ZOOM_STEP)}
              disabled={scale >= MAX_SCALE}
              aria-label="Zum masuk"
              className="inline-flex size-11 items-center justify-center rounded-md border border-white/25 text-white transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white disabled:opacity-40"
            >
              <ZoomIn className="size-5" aria-hidden="true" />
            </button>
            <span aria-hidden="true" className="mx-1 h-6 w-px bg-white/20" />
            <button
              type="button"
              onClick={resetView}
              disabled={!zoomed}
              aria-label="Set semula zoom"
              className="inline-flex h-11 items-center justify-center gap-1.5 rounded-md border border-white/25 px-3 text-sm font-semibold text-white transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white disabled:opacity-40"
            >
              <RotateCcw className="size-4" aria-hidden="true" />
              Reset
            </button>
          </div>
        </div>
      </dialog>
    </>
  )
}
