import { ChapterList } from '@/components/quick/chapter-list'
import { getInitialSkrin1Data } from '@/lib/initial-data'

export const dynamic = 'force-dynamic'

export default async function Page() {
  const { initialChapters, initialAccount } = await getInitialSkrin1Data()
  return <ChapterList initialChapters={initialChapters} initialAccount={initialAccount} />
}
