import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { ChevronLeft } from 'lucide-react'
import { auth } from '@/auth'
import { prisma } from '@/lib/prisma'
import { PLAN_POLICIES } from '@/lib/config'
import { getEffectivePlan } from '@/lib/quota'
import { getChapter } from '@/lib/chapters'
import { getSetType } from '@/lib/sets'
import { ChapterChip, PageTitle } from '@/components/shared'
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
          select: {
            id: true,
            turutan: true,
            question: {
              select: {
                id: true,
                paparanKertas: true,
                nomborSoalan: true,
                jenis: true,
                babUtama: true,
                babSampingan: true,
                markah: true,
                jawapanStatus: true,
                imejKey: true,
                bercampur: true,
                jawapanHuruf: true,
                skemaKey: true,
              },
            },
          },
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

      <PageTitle
        title="Set anda"
        description={`${generatedSet.babKod.length} bab · ${spesifikasi?.nama ?? generatedSet.jenis} · ${items.length} unit · ${generatedSet.jumlahMarkah} markah.`}
      />

      <p className="flex flex-wrap items-center gap-1">
        {generatedSet.babKod.map((k) => (
          <ChapterChip key={k} kod={k} />
        ))}
        <Link
          href="/matematik/set"
          className="inline-flex min-h-11 items-center rounded-md px-2 text-xs font-semibold text-primary underline-offset-2 hover:underline"
        >
          Jana baru
        </Link>
      </p>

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

      <ul className="flex flex-col gap-3 md:grid md:grid-cols-2 md:items-start">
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

      <p className="text-xs leading-relaxed text-muted">
        {`Bab terlibat: ${generatedSet.babKod.map((k) => getChapter(k)?.nama ?? k).join(' · ')}`}
      </p>

      <p className="text-xs leading-relaxed text-muted">
        Terjumpa soalan rosak teruk? Tangkap skrin dan laporkan di{' '}
        <Link
          href="/akaun#maklum-balas"
          className="inline-flex min-h-11 items-center font-semibold text-primary underline underline-offset-2"
        >
          maklum balas
        </Link>
        .
      </p>
    </div>
  )
}
