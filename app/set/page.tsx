import type { Metadata } from 'next'
import { SetBuilder } from '@/components/set/set-builder'

export const metadata: Metadata = { title: 'Set Soalan — SmartBank Study' }

export default function SetPage() {
  return <SetBuilder />
}
