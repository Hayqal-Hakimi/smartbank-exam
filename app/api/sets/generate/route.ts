import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { auth } from '@/auth'
import { attachDeviceCookie, getRequestMeta, handleApiError } from '@/lib/api-helpers'
import { isValidChapterCode } from '@/lib/chapters'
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
    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json(
        {
          error: 'Sila log masuk dengan Google untuk menjana set soalan.',
          code: 'UNAUTHORIZED',
        },
        { status: 401 },
      )
    }
    const userId = session.user.id

    const body = await request.json().catch(() => null)
    const data = generateSetSchema.parse(body)

    const meta = await getRequestMeta()
    const { result, quota } = await consumeQuotaAndRun(
      {
        userId,
        action: data.mode === 'PANTAS' ? 'PANTAS_GENERATED' : 'SET_GENERATED',
        deviceToken: meta.deviceToken,
        userAgent: meta.userAgent,
        ipAddress: meta.ipAddress,
      },
      async (tx) => {
        const candidates = await tx.question.findMany({
          where: {
            aktif: true,
            babUtama: { in: data.bab },
            ...(data.jenis !== 'campur' ? { jenis: data.jenis } : {}),
            ...(data.hanyaSkema ? { jawapanStatus: 'ada_skema' as const } : {}),
          },
        })

        const selection = selectQuestionsForSet(candidates, {
          mode: data.mode,
          jenis: data.jenis,
          selectedBabs: data.bab,
          hanyaSkema: data.hanyaSkema,
        })

        if (selection.items.length === 0) {
          throw new QuotaError(
            'QUOTA_EXCEEDED',
            'Tiada soalan memenuhi pilihan ini. Kuota tidak ditolak.',
            404,
          )
        }

        const createdSet = await tx.generatedSet.create({
          data: {
            userId,
            mode: data.mode,
            jenis: data.jenis,
            babKod: data.bab,
            hanyaSkema: data.hanyaSkema,
            sasaranMarkah: selection.sasaranMarkah,
            jumlahMarkah: selection.jumlahMarkah,
            notaTambahan: selection.notaTambahan,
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
    return attachDeviceCookie(res, meta.deviceToken, meta.isNewDeviceCookie)
  } catch (err) {
    return handleApiError(err)
  }
}
