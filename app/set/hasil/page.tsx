import { redirect } from 'next/navigation'

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export default async function LegacySetResultPage({ searchParams }: Props) {
  const sp = await searchParams
  const setId = typeof sp.id === 'string' ? sp.id : null
  redirect(setId ? `/matematik/set/hasil?id=${encodeURIComponent(setId)}` : '/matematik/set')
}
