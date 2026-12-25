import type { Metadata } from 'next'
import { ChapterList } from '@/components/quick/chapter-list'
import { getInitialSkrin1Data } from '@/lib/initial-data'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = {
  title: 'Matematik — SmartBank Study',
  description: 'Bank soalan SPM Matematik Tingkatan 4 dan 5: 19 kod bab (T1–T3, T4, T5), tapis ikut bab dan jenis, bina set latihan.',
}

export default async function Page() {
  const { initialChapters, initialAccount } = await getInitialSkrin1Data()
  return <ChapterList initialChapters={initialChapters} initialAccount={initialAccount} />
}
