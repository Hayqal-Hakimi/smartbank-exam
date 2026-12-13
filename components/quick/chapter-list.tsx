'use client'

import { useState } from 'react'
import { PageTitle } from '@/components/shared'
import { ChapterAccordion } from '@/components/chapter-accordion'
import { JenisPicker, type JenisOpsyen } from '@/components/jenis-picker'
import { TapisJawapan } from '@/components/tapis-jawapan'
import { BarLihat } from '@/components/bar-lihat'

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
  const [hanyaJawapan, setHanyaJawapan] = useState(false)

  const cukupBab = dipilih.length >= MIN_BAB
  const sedia = cukupBab && jenis !== null
  const href = sedia
    ? `/pantas?bab=${dipilih.join(',')}&jenis=${jenis}${hanyaJawapan ? '&jawapan=1' : ''}`
    : '/'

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

      <TapisJawapan aktif={hanyaJawapan} onTukar={setHanyaJawapan} />

      <BarLihat
        href={href}
        sedia={sedia}
        nota={cukupBab ? 'Pilih jenis soalan.' : `Pilih sekurang-kurangnya ${MIN_BAB} bab.`}
      />
    </div>
  )
}
