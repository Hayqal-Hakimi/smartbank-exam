import type { Metadata } from 'next'
import { cookies } from 'next/headers'
import { PilihSubjek } from '@/components/pilih-subjek'
import { CHAPTERS } from '@/lib/chapters'
import { getChapterCounts } from '@/lib/initial-data'
import { KUKI_PENGENALAN, sudahLihatPengenalan } from '@/lib/subjek'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Pilih Subjek — SmartBank Study',
  description: 'Pilih subjek teras SPM untuk praktik soalan.',
}

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export default async function Page({ searchParams }: Props) {
  const { subjek } = await searchParams
  const subjekAwal = Array.isArray(subjek) ? subjek[0] : subjek
  const sudahLihat = sudahLihatPengenalan((await cookies()).get(KUKI_PENGENALAN)?.value)
  const { counts } = await getChapterCounts(null)
  const jumlahSoalan = Object.values(counts).reduce((jumlah, n) => jumlah + n, 0)

  return (
    <PilihSubjek
      subjekAwal={subjekAwal}
      introAwal={!subjekAwal && !sudahLihat}
      jumlahSoalan={jumlahSoalan}
      bilanganBab={CHAPTERS.length}
    />
  )
}
