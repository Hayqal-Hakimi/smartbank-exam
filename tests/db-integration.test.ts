import assert from 'node:assert/strict'
import { prisma } from '../lib/prisma'
import { consumeQuotaAndRun, QuotaError, getUserQuotaStatus } from '../lib/quota'
import { selectQuestionsForSet } from '../lib/set-generator'
import { signedR2GetUrl } from '../lib/r2'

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
    // 1. Semak kiraan unit aktif dalam app.questions = 3,977 dan public.unit kekal 5,555
    const appCount = await prisma.question.count({ where: { aktif: true } })
    assert.equal(appCount, 3977)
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

    // 3. Kunci imej wujud; signed URL pendek (jika kredensial R2 ada) pulangkan HTTP 200
    assert.ok(genSet.items[0]!.imejKey)
    const firstUrl = signedR2GetUrl(genSet.items[0]!.imejKey)
    if (firstUrl) {
      const r2Resp = await fetch(firstUrl, { headers: { Range: 'bytes=0-1023' } })
      assert.ok([200, 206].includes(r2Resp.status))
      await r2Resp.body?.cancel()
    }

    // 4. PERCUMA: 2 set, 3 Pantas, 3 PDF — kaunter berasingan dan had dicapai
    for (let i = 1; i <= 2; i++) {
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
          async () => ({ result: 3 }),
        ),
      (err: unknown) => err instanceof QuotaError && err.code === 'QUOTA_EXCEEDED',
    )

    for (let i = 1; i <= 3; i++) {
      await consumeQuotaAndRun(
        {
          userId: user.id,
          action: 'PANTAS_GENERATED',
          deviceToken: 'dev-1',
          ipAddress: '203.0.113.10',
        },
        async () => ({ result: i }),
      )
    }
    await assert.rejects(
      () =>
        consumeQuotaAndRun(
          {
            userId: user.id,
            action: 'PANTAS_GENERATED',
            deviceToken: 'dev-1',
            ipAddress: '203.0.113.10',
          },
          async () => ({ result: 4 }),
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

    // 6. Uji naik taraf ke MAX: 9 Pantas / 6 set / PDF tanpa had, reset 24 jam
    const upgradedAt = new Date()
    await prisma.user.update({
      where: { id: user.id },
      data: {
        plan: 'MAX',
        planStartedAt: upgradedAt,
        planExpiresAt: new Date(upgradedAt.getTime() + 30 * 86400 * 1000),
      },
    })
    const statusAfterUpgrade = await getUserQuotaStatus(user.id)
    assert.equal(statusAfterUpgrade.plan, 'MAX')
    assert.equal(statusAfterUpgrade.pantasLimit, 9)
    assert.equal(statusAfterUpgrade.setLimit, 6)
    assert.equal(statusAfterUpgrade.pdfLimit, null)
    assert.equal(statusAfterUpgrade.pdfRemaining, null)
    assert.equal(statusAfterUpgrade.setRemaining, 6)
    assert.equal(
      statusAfterUpgrade.resetAt?.getTime(),
      upgradedAt.getTime() + 24 * 3600 * 1000,
    )

    // PDF tanpa had: 6 jana melebihi had lama PRO (5) tetap berjaya
    for (let i = 1; i <= 6; i++) {
      await consumeQuotaAndRun(
        {
          userId: user.id,
          action: 'PDF_GENERATED',
          deviceToken: 'dev-1',
          ipAddress: '203.0.113.10',
        },
        async () => ({ result: i }),
      )
    }
    const statusAfterPdf = await getUserQuotaStatus(user.id)
    assert.equal(statusAfterPdf.pdfLimit, null)
    assert.equal(statusAfterPdf.pdfUsed, 6)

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
