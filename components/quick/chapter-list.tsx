'use client'

import { useState } from 'react'
import { PageTitle } from '@/components/shared'
import { ChapterAccordion } from '@/components/chapter-accordion'
import { JenisPicker, type JenisOpsyen } from '@/components/jenis-picker'
import { buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'

const MIN_BAB = 2
const MAX_BAB = 3

type JenisSoalan = 'campur' | 'objektif' | 'subjektif'

const JENIS: JenisOpsyen[] = [
  { value: 'campur', nama: 'Campur' },
  { value: 'objektif', nama: 'Objektif' },
  { value: 'subjektif', nama: 'Subjektif' },
]

export function ChapterList() {
  const [dipilih, setDipilih] = useState<string[]>([])
  const [jenis, setJenis] = useState<JenisSoalan | null>(null)

  const cukupBab = dipilih.length >= MIN_BAB
  const sedia = cukupBab && jenis !== null
  const href = sedia ? `/pantas?bab=${dipilih.join(',')}&jenis=${jenis}` : '/'

  return (
    <div className="flex flex-1 flex-col gap-4">
      <PageTitle title="Soalan Pantas" description="Pilih 2–3 bab, pilih jenis soalan, kemudian lihat soalan." />

      <ChapterAccordion dipilih={dipilih} setDipilih={setDipilih} max={MAX_BAB} />

      <JenisPicker
        tajuk="Pilih jenis soalan"
        opsyen={JENIS}
        nilai={jenis}
        onPilih={(v) => setJenis(v as JenisSoalan)}
        disabled={!cukupBab}
        nota={!cukupBab ? `Pilih ${MIN_BAB} bab dahulu` : undefined}
      />

      <div className="sticky bottom-16 z-10 mt-auto -mx-4 flex flex-col gap-1 border-t bg-surface px-4 py-3">
        <a
          href={href}
          aria-disabled={!sedia}
          className={cn(buttonVariants(), 'w-full', !sedia && 'pointer-events-none opacity-50')}
        >
          Lihat soalan
        </a>
        {!sedia && (
          <p className="text-xs text-muted">{cukupBab ? 'Pilih jenis soalan.' : `Pilih sekurang-kurangnya ${MIN_BAB} bab.`}</p>
        )}
      </div>
    </div>
  )
}
