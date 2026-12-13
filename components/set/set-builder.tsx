'use client'

import { useState } from 'react'
import { SET_TYPES, type SetType } from '@/lib/sets'
import { PageTitle } from '@/components/shared'
import { ChapterAccordion } from '@/components/chapter-accordion'
import { JenisPicker } from '@/components/jenis-picker'
import { TapisJawapan } from '@/components/tapis-jawapan'
import { BarLihat } from '@/components/bar-lihat'
import { StepIndicator } from '@/components/set/step-indicator'

const MAX_BAB = 6

export function SetBuilder() {
  const [babDipilih, setBabDipilih] = useState<string[]>([])
  const [jenisSet, setJenisSet] = useState<SetType | null>(null)
  const [hanyaJawapan, setHanyaJawapan] = useState(false)

  const sedia = babDipilih.length > 0 && jenisSet !== null
  const href = sedia
    ? `/set/hasil?bab=${babDipilih.join(',')}&jenis=${jenisSet}${hanyaJawapan ? '&jawapan=1' : ''}`
    : '/set'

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

      <TapisJawapan aktif={hanyaJawapan} onTukar={setHanyaJawapan} />

      <BarLihat
        href={href}
        sedia={sedia}
        nota={babDipilih.length === 0 ? 'Pilih sekurang-kurangnya 1 bab.' : 'Pilih jenis set.'}
      />
    </div>
  )
}
