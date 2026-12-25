import type { Metadata } from 'next'
import { SetBuilder } from '@/components/set/set-builder'
import { getInitialSkrin1Data } from '@/lib/initial-data'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Set Soalan Matematik — SmartBank Study' }

export default async function SetPage() {
  const { initialChapters, initialAccount } = await getInitialSkrin1Data()
  return <SetBuilder initialChapters={initialChapters} initialAccount={initialAccount} />
}
