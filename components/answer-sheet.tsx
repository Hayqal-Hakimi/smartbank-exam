'use client'

import { useRef } from 'react'
import { X } from 'lucide-react'
import type { JenisJawapan } from '@/lib/mock-data'
import { AnswerBadge, DemoNote, QuestionImagePlaceholder } from '@/components/shared'
import { Button } from '@/components/ui/button'

export function AnswerSheet({ kertas, jawapan }: { kertas: string; jawapan: Exclude<JenisJawapan, 'tiada'> }) {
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
        className="fixed inset-x-0 top-auto bottom-0 m-0 mx-auto h-[80dvh] max-h-[80dvh] w-full max-w-md rounded-t-lg border bg-surface p-0 text-text backdrop:bg-text/40"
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
            <QuestionImagePlaceholder label="halaman 1" className="aspect-[1/1.414] w-full" />
            <QuestionImagePlaceholder label="halaman 2" className="aspect-[1/1.414] w-full" />
          </div>

          <div className="flex items-center justify-between gap-3 border-t p-4">
            <DemoNote />
            <Button variant="outline" onClick={() => ref.current?.close()}>
              Tutup
            </Button>
          </div>
        </div>
      </dialog>
    </>
  )
}
