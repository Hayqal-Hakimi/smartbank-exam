import { QuickQuestions } from '@/components/quick/quick-questions'
import { parseFilters } from '@/lib/mock-data'

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { bab, jenis } = parseFilters(await searchParams)
  return <QuickQuestions initialBab={bab} initialJenis={jenis} />
}
