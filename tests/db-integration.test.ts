import assert from 'node:assert/strict'
import { prisma } from '../lib/prisma'
import { consumeQuotaAndRun, QuotaError, getUserQuotaStatus } from '../lib/quota'
import { selectQuestionsForSet } from '../lib/set-generator'
import { buildR2Url } from '../lib/r2'

async function main() {
  const testEmail = `ujian-e2e-${Date.now()}@smartbank.local`
  const user = await prisma.user.create({
    data: {
      email: testEmail,
      name: 'Pelajar Ujian E2E',
      plan: 'PERCUMA',
    },
  })

  try {
    // 1. Semak kiraan unit siap dalam app.questions = 4,495 dan public.unit kekal 5,555
    const appCount = await prisma.question.count({ where: { aktif: true } })
    assert.equal(appCount, 4495)
    const [{ cnt: publicCount }] = await prisma.$queryRawUnsafe<Array<{ cnt: bigint }>>(
      'SELECT count(*) AS cnt FROM public.unit',
    )
    assert.equal(Number(publicCount), 5555)

    // 2. Uji penjanaan set 100 markah subjektif + campur daripada data Neon sebenar
    const subjPool = await prisma.question.findMany({
      where: { aktif: true, babUtama: { in: ['T4-B1', 'T5-B2', 'T1-T3'] } },
    })
    const genSet = selectQuestionsForSet(subjPool, {
      mode: 'SET',
      jenis: 'campur',
      selectedBabs: ['T4-B1', 'T5-B2', 'T1-T3'],
    })
    assert.ok(genSet.items.length > 0)
    assert.ok(genSet.jumlahMarkah >= 100)

    // 3. Uji URL R2 sebenar daripada DB pulangkan HTTP 200
    const firstUrl = buildR2Url(genSet.items[0]!.imejKey)
    assert.ok(firstUrl)
    const r2Resp = await fetch(firstUrl!, { method: 'HEAD' })
    assert.equal(r2Resp.status, 200)

    // 4. Uji kuota pelayan atomik (5 set dibenarkan, ke-6 ditolak dengan QUOTA_EXCEEDED)
    for (let i = 1; i <= 5; i++) {
      await consumeQuotaAndRun(
        {
          userId: user.id,
          action: 'SET_GENERATED',
          deviceToken: 'dev-1',
          ipAddress: '203.0.113.10',
          userAgent: 'SmartBankTest/1.0',
        },
        async () => ({ result: i, refId: `test-${i}` }),
      )
    }

    await assert.rejects(
      () =>
        consumeQuotaAndRun(
          {
            userId: user.id,
            action: 'SET_GENERATED',
            deviceToken: 'dev-1',
            ipAddress: '203.0.113.10',
          },
          async () => ({ result: 6 }),
        ),
      (err: unknown) => err instanceof QuotaError && err.code === 'QUOTA_EXCEEDED',
    )

    // 5. Uji had peranti (dev-2 dan dev-3 lulus untuk PDF, dev-4 ditolak DEVICE_CAP_REACHED)
    for (const dev of ['dev-2', 'dev-3']) {
      await consumeQuotaAndRun(
        {
          userId: user.id,
          action: 'PDF_GENERATED',
          deviceToken: dev,
          ipAddress: '203.0.113.10',
        },
        async () => ({ result: dev }),
      )
    }
    await assert.rejects(
      () =>
        consumeQuotaAndRun(
          {
            userId: user.id,
            action: 'PDF_GENERATED',
            deviceToken: 'dev-4',
            ipAddress: '203.0.113.10',
          },
          async () => ({ result: 'dev-4' }),
        ),
      (err: unknown) => err instanceof QuotaError && err.code === 'DEVICE_CAP_REACHED',
    )

    // 6. Uji naik taraf pelan RM10 membuka had ke 30 set/hari
    await prisma.user.update({
      where: { id: user.id },
      data: {
        plan: 'RM10',
        planExpiresAt: new Date(Date.now() + 30 * 86400 * 1000),
      },
    })
    const statusAfterUpgrade = await getUserQuotaStatus(user.id)
    assert.equal(statusAfterUpgrade.plan, 'RM10')
    assert.equal(statusAfterUpgrade.setLimit, 30)
    assert.equal(statusAfterUpgrade.setRemaining, 25)

    console.log('Semua ujian integrasi DB Neon + R2 + Kuota + Peranti LULUS!')
  } finally {
    await prisma.user.delete({ where: { id: user.id } })
    await prisma.$disconnect()
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
