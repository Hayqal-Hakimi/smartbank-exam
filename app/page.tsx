import type { Metadata } from 'next'
import { PilihSubjek } from '@/components/pilih-subjek'
import { CHAPTERS } from '@/lib/chapters'
import { getChapterCounts } from '@/lib/initial-data'

export const revalidate = 3600

export const metadata: Metadata = {
  title: 'Pilih Subjek — SmartBank Study',
  description: 'Pilih subjek teras SPM untuk praktik soalan.',
}

export default async function Page() {
  const { counts } = await getChapterCounts(null)
  const jumlahSoalan = Object.values(counts).reduce((jumlah, n) => jumlah + n, 0)

  return (
    <PilihSubjek
      jumlahSoalan={jumlahSoalan}
      bilanganBab={CHAPTERS.length}
    />
  )
}
