'use client'

import { useState } from 'react'
import { SET_TYPES, type SetType } from '@/lib/sets'
import { PageTitle } from '@/components/shared'
import { ChapterAccordion } from '@/components/chapter-accordion'
import { JenisPicker } from '@/components/jenis-picker'
import { StepIndicator } from '@/components/set/step-indicator'
import { buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'

const MAX_BAB = 6

export function SetBuilder() {
  const [babDipilih, setBabDipilih] = useState<string[]>([])
  const [jenisSet, setJenisSet] = useState<SetType | null>(null)

  const sedia = babDipilih.length > 0 && jenisSet !== null
  const href = sedia ? `/set/hasil?bab=${babDipilih.join(',')}&jenis=${jenisSet}` : '/set'

  return (
    <div className="flex flex-1 flex-col gap-4">
      <PageTitle title="Set Soalan" description="Pilih 1–6 bab, pilih jenis set, kemudian lihat soalan." />
      <StepIndicator current={jenisSet ? 2 : 1} />

      <ChapterAccordion dipilih={babDipilih} setDipilih={setBabDipilih} max={MAX_BAB} />

      <JenisPicker
        tajuk="Pilih jenis set"
        opsyen={SET_TYPES}
        nilai={jenisSet}
        onPilih={(v) => setJenisSet(v as SetType)}
        disabled={babDipilih.length === 0}
        nota={babDipilih.length === 0 ? 'Pilih bab dahulu' : undefined}
      />

      <div className="sticky bottom-16 z-10 mt-auto -mx-4 flex flex-col gap-1 border-t bg-surface px-4 py-3">
        <a
          href={href}
          aria-disabled={!sedia}
          className={cn(buttonVariants(), 'w-full', !sedia && 'pointer-events-none opacity-50')}
        >
          Lihat soalan
        </a>
        {!sedia && <p className="text-xs text-muted">{babDipilih.length === 0 ? 'Pilih sekurang-kurangnya 1 bab.' : 'Pilih jenis set.'}</p>}
      </div>
    </div>
  )
}
