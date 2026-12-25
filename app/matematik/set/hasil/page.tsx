import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { ChevronLeft } from 'lucide-react'
import { auth } from '@/auth'
import { prisma } from '@/lib/prisma'
import { PLAN_POLICIES } from '@/lib/config'
import { getEffectivePlan } from '@/lib/quota'
import { getSetType } from '@/lib/sets'
import { ChapterChip } from '@/components/shared'
import { QuestionCard } from '@/components/question-card'
import { PdfActions } from '@/components/pdf-actions'

export const metadata: Metadata = { title: 'Set Soalan — SmartBank Study' }

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export default async function SetResultPage({ searchParams }: Props) {
  const sp = await searchParams
  const setId = typeof sp.id === 'string' ? sp.id : null
  if (!setId) redirect('/matematik/set')

  const session = await auth()
  if (!session?.user?.id) redirect('/akaun')

  const [generatedSet, dbUser, existingSaved] = await Promise.all([
    prisma.generatedSet.findFirst({
      where: { id: setId, userId: session.user.id },
      include: {
        items: {
          orderBy: { turutan: 'asc' },
          include: { question: true },
        },
      },
    }),
    prisma.user.findUnique({
      where: { id: session.user.id },
      select: { plan: true, planExpiresAt: true },
    }),
    prisma.savedSet.findFirst({
      where: { generatedSetId: setId, userId: session.user.id },
      select: { id: true },
    }),
  ])

  if (!generatedSet) redirect('/matematik/set')

  const watermark = session.user.email ?? session.user.name ?? 'SmartBank Study'

  const effectivePlan =
    session.user.role === 'ADMIN'
      ? 'MAX'
      : dbUser
        ? getEffectivePlan(dbUser.plan, dbUser.planExpiresAt)
        : 'PERCUMA'
  const canSaveSet = PLAN_POLICIES[effectivePlan].allowSaveSet
  const spesifikasi = getSetType(generatedSet.jenis)
  const items = generatedSet.items
  const tiadaSkema = items.filter((item) => item.question.jawapanStatus === 'tiada')
  const tajuk = `Set ${spesifikasi?.nama ?? generatedSet.jenis} (${generatedSet.babKod.join(', ')})`

  return (
    <div className="motion-skrin flex flex-col gap-3">
      <Link
        href="/matematik/set"
        className="-ml-2 inline-flex min-h-11 w-fit items-center gap-1 rounded-md px-2 text-sm font-semibold text-primary transition-colors duration-150 hover:bg-accent"
      >
        <ChevronLeft className="size-5" aria-hidden="true" />
        Set Soalan
      </Link>

      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold">Set anda</h1>
        <p className="text-sm text-muted tabular-nums">
          {`${generatedSet.babKod.length} bab · ${spesifikasi?.nama ?? generatedSet.jenis} · ${items.length} unit · ${generatedSet.jumlahMarkah} markah`}
        </p>
        <p className="flex flex-wrap gap-1 pt-1">
          {generatedSet.babKod.map((k) => (
            <ChapterChip key={k} kod={k} />
          ))}
        </p>
      </div>

      {generatedSet.notaTambahan && (
        <p className="rounded-lg border border-primary/30 bg-accent px-3 py-2 text-xs font-medium text-primary">
          {generatedSet.notaTambahan}
        </p>
      )}

      {tiadaSkema.length > 0 && (
        <div className="rounded-lg border border-warn/40 bg-surface p-3 text-xs leading-relaxed text-warn">
          <p className="font-semibold">
            {`${tiadaSkema.length} unit tiada skema jawapan (disenaraikan di muka depan PDF):`}
          </p>
          <p className="mt-1">
            {tiadaSkema.map((x) => `Soalan ${x.turutan} (${x.question.babUtama})`).join(' · ')}
          </p>
        </div>
      )}

      <ul className="flex flex-col gap-2 md:grid md:grid-cols-2 md:items-start">
        {items.map((item) => (
          <li key={item.id}>
            <QuestionCard
              index={item.turutan - 1}
              question={{
                id: item.question.id,
                paparanKertas: item.question.paparanKertas,
                nomborSoalan: item.question.nomborSoalan,
                jenis: item.question.jenis,
                babUtama: item.question.babUtama,
                babSampingan: item.question.babSampingan,
                markah: item.question.markah,
                jawapanStatus: item.question.jawapanStatus,
                adaImej: Boolean(item.question.imejKey),
                bercampur: item.question.bercampur,
              }}
              query={`?setId=${encodeURIComponent(generatedSet.id)}`}
              watermark={watermark}
            />
          </li>
        ))}
      </ul>

      <PdfActions
        showSaveSet
        canSaveSet={canSaveSet}
        initialSaved={Boolean(existingSaved)}
        payload={{
          id: generatedSet.id,
          tajuk,
          babKod: generatedSet.babKod,
          jumlahMarkah: generatedSet.jumlahMarkah,
          notaTambahan: generatedSet.notaTambahan,
          items: items.map((item) => ({
            id: item.question.id,
            turutan: item.turutan,
            paparanKertas: item.question.paparanKertas,
            nomborSoalan: item.question.nomborSoalan,
            jenis: item.question.jenis,
            babUtama: item.question.babUtama,
            markah: item.question.markah,
            jawapanStatus: item.question.jawapanStatus,
            jawapanHuruf: item.question.jawapanHuruf,
            adaSkema: Boolean(item.question.skemaKey),
          })),
        }}
      />
    </div>
  )
}
