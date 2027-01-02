import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { auth } from '@/auth'
import {
  attachDeviceCookie,
  getRequestMeta,
  handleApiError,
  verifySameOrigin,
  withNoStore,
} from '@/lib/api-helpers'
import { isValidChapterCode } from '@/lib/chapters'
import { APP_CONFIG } from '@/lib/config'
import { QuotaError, consumeQuotaAndRun } from '@/lib/quota'
import { selectQuestionsForSet } from '@/lib/set-generator'

const generateSetSchema = z
  .object({
    mode: z.enum(['PANTAS', 'SET']),
    jenis: z.enum(['subjektif', 'campur', 'objektif']),
    bab: z.array(
      z.string().refine(isValidChapterCode, { message: 'Kod bab tidak sah.' }),
    ),
    hanyaSkema: z.boolean().default(false),
  })
  .superRefine((data, ctx) => {
    if (new Set(data.bab).size !== data.bab.length) {
      ctx.addIssue({
        code: 'custom',
        path: ['bab'],
        message: 'Kod bab tidak boleh berulang.',
      })
      return
    }
    const min = 1
    const max = data.mode === 'PANTAS' ? 3 : 6
    if (data.bab.length < min || data.bab.length > max) {
      ctx.addIssue({
        code: 'custom',
        path: ['bab'],
        message:
          data.mode === 'PANTAS'
            ? `Pilih ${min} hingga ${max} bab untuk mod Pantas.`
            : `Pilih ${min} hingga ${max} bab untuk mod Set.`,
      })
    }
  })

export async function POST(request: NextRequest) {
  try {
    const badOrigin = verifySameOrigin(request)
    if (badOrigin) return badOrigin
    const session = await auth()
    if (!session?.user?.id) {
      return withNoStore(
        NextResponse.json(
          {
            error: 'Sila log masuk dengan Google untuk menjana set soalan.',
            code: 'UNAUTHORIZED',
          },
          { status: 401 },
        ),
      )
    }
    const userId = session.user.id

    const body = await request.json().catch(() => null)
    const data = generateSetSchema.parse(body)

    const meta = await getRequestMeta()
    if (!APP_CONFIG.localTest && !meta.fingerprint) {
      return withNoStore(
        NextResponse.json(
          { error: 'Pengesahan pelayar diperlukan. Muat semula halaman dan cuba lagi.' },
          { status: 400 },
        ),
      )
    }
    const { result, quota } = await consumeQuotaAndRun(
      {
        userId,
        action: data.mode === 'PANTAS' ? 'PANTAS_GENERATED' : 'SET_GENERATED',
        deviceToken: meta.deviceToken,
        fingerprint: meta.fingerprint,
        userAgent: meta.userAgent,
        ipAddress: meta.ipAddress,
      },
      async (tx) => {
        // Anti-ulang: soalan yang pernah masuk mana-mana set pengguna tidak ditawarkan semula.
        const seen = await tx.generatedSetItem.findMany({
          where: { generatedSet: { userId } },
          select: { questionId: true },
          distinct: ['questionId'],
        })
        const seenIds = seen.map((s) => s.questionId)
        const candidates = await tx.question.findMany({
          where: {
            aktif: true,
            babUtama: { in: data.bab },
            ...(seenIds.length > 0 ? { id: { notIn: seenIds } } : {}),
            ...(data.jenis !== 'campur' ? { jenis: data.jenis } : {}),
            ...(data.hanyaSkema ? { jawapanStatus: 'ada_skema' as const } : {}),
          },
          select: {
            id: true,
            kertas: true,
            paparanKertas: true,
            sumber: true,
            tahun: true,
            negeri: true,
            nomborSoalan: true,
            jenis: true,
            babUtama: true,
            babSampingan: true,
            markah: true,
            jawapanStatus: true,
            jawapanHuruf: true,
            puncaTiada: true,
            imejKey: true,
            skemaKey: true,
            bercampur: true,
          },
        })

        const selection = selectQuestionsForSet(candidates, {
          mode: data.mode,
          jenis: data.jenis,
          selectedBabs: data.bab,
          hanyaSkema: data.hanyaSkema,
        })

        if (!selection.stokCukup) {
          throw new QuotaError(
            'STOCK_INSUFFICIENT',
            selection.kekurangan ?? 'Baki soalan tidak cukup. Kuota tidak ditolak.',
            422,
          )
        }

        if (selection.items.length === 0) {
          throw new QuotaError(
            'STOCK_INSUFFICIENT',
            'Tiada soalan memenuhi pilihan ini. Kuota tidak ditolak.',
            422,
          )
        }

        const notaDilangkau =
          selection.babDilangkau.length > 0
            ? `Bab ${selection.babDilangkau.join(', ')} tiada baki soalan untuk pilihan ini — dilangkau, slot dialihkan kepada bab lain.`
            : null
        const notaTambahan =
          [selection.notaTambahan, notaDilangkau].filter(Boolean).join(' ') || null

        const createdSet = await tx.generatedSet.create({
          data: {
            userId,
            mode: data.mode,
            jenis: data.jenis,
            babKod: data.bab,
            hanyaSkema: data.hanyaSkema,
            sasaranMarkah: selection.sasaranMarkah,
            jumlahMarkah: selection.jumlahMarkah,
            notaTambahan,
            items: {
              create: selection.items.map((question, index) => ({
                questionId: question.id,
                turutan: index + 1,
              })),
            },
          },
        })

        return { result: createdSet, refId: createdSet.id }
      },
    )

    const res = NextResponse.json({ setId: result.id, quota }, { status: 201 })
    return withNoStore(attachDeviceCookie(res, meta.deviceToken, meta.isNewDeviceCookie))
  } catch (err) {
    return handleApiError(err)
  }
}
