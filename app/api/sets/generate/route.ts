import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { auth } from '@/auth'
import { attachDeviceCookie, getRequestMeta, handleApiError } from '@/lib/api-helpers'
import { isValidChapterCode } from '@/lib/chapters'
import { PLAN_POLICIES } from '@/lib/config'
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
    tahun: z.number().int().nullable().optional(),
    negeri: z.string().trim().min(1).nullable().optional(),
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
    const min = data.mode === 'PANTAS' ? 2 : 1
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
        action: 'SET_GENERATED',
        deviceToken: meta.deviceToken,
        userAgent: meta.userAgent,
        ipAddress: meta.ipAddress,
      },
      async (tx, effectivePlan) => {
        if (
          (data.tahun != null || data.negeri != null) &&
          !PLAN_POLICIES[effectivePlan].allowYearFilter
        ) {
          throw new QuotaError(
            'PLAN_REQUIRED',
            'Tapis tahun dan negeri hanya untuk pelan RM10.',
            403,
          )
        }

        const candidates = await tx.question.findMany({
          where: {
            aktif: true,
            babUtama: { in: data.bab },
            ...(data.jenis !== 'campur' ? { jenis: data.jenis } : {}),
            ...(data.hanyaSkema ? { jawapanStatus: 'ada_skema' as const } : {}),
            ...(data.tahun != null ? { tahun: data.tahun } : {}),
            ...(data.negeri != null ? { negeri: data.negeri } : {}),
          },
        })

        const selection = selectQuestionsForSet(candidates, {
          mode: data.mode,
          jenis: data.jenis,
          selectedBabs: data.bab,
          hanyaSkema: data.hanyaSkema,
          tahun: data.tahun,
          negeri: data.negeri,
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
            tapisTahun: data.tahun ?? null,
            tapisNegeri: data.negeri ?? null,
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
