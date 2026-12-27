import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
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
    // 1. Semak app.questions mempunyai unit aktif dan public.unit kekal 5,555
    const appCount = await prisma.question.count({ where: { aktif: true } })
    assert.ok(appCount > 0)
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

    // 7. Kongsi kuota PERCUMA antara 2 akaun pada peranti sama (token atau fingerprint);
    //    PDF tidak dikongsi; akaun ke-3 disekat DEVICE_CAP_REACHED.
    {
      const tag = `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`
      const emails = ['a', 'b', 'c'].map((s) => `ujian-kongsi-${tag}-${s}@smartbank.local`)
      const signature = {
        deviceToken: `kongsi-${tag}`,
        fingerprint: crypto.randomUUID().replaceAll('-', '').padEnd(32, '0').slice(0, 32),
        ipAddress: '203.0.113.10',
      }
      try {
        const [kongsiA, kongsiB, kongsiC] = await Promise.all(
          emails.map((email) =>
            prisma.user.create({
              data: { email, name: `Ujian Kongsi ${email.slice(-1)}`, plan: 'PERCUMA' },
            }),
          ),
        )
        const jana = (
          userId: string,
          action: 'PANTAS_GENERATED' | 'SET_GENERATED' | 'PDF_GENERATED',
          deviceToken: string = signature.deviceToken,
        ) =>
          consumeQuotaAndRun(
            {
              userId,
              action,
              deviceToken,
              fingerprint: signature.fingerprint,
              ipAddress: signature.ipAddress,
            },
            async () => ({ result: 1, refId: `kongsi-${action}` }),
          )

        for (const action of [
          'SET_GENERATED',
          'SET_GENERATED',
          'PANTAS_GENERATED',
          'PANTAS_GENERATED',
        ] as const) {
          await jana(kongsiA.id, action)
        }

        const bTanpaPeranti = await getUserQuotaStatus(kongsiB.id)
        assert.equal(bTanpaPeranti.pantasUsed, 0)
        assert.equal(bTanpaPeranti.setUsed, 0)

        for (const scope of [
          { deviceToken: signature.deviceToken },
          { fingerprint: signature.fingerprint },
        ]) {
          const b = await getUserQuotaStatus(kongsiB.id, new Date(), scope)
          assert.equal(b.pantasUsed, 2)
          assert.equal(b.pantasRemaining, 1)
          assert.equal(b.setUsed, 2)
          assert.equal(b.setRemaining, 0)
        }

        const { quota: bSelepasPantas } = await jana(kongsiB.id, 'PANTAS_GENERATED')
        assert.equal(bSelepasPantas.pantasUsed, 3)
        assert.equal(bSelepasPantas.pantasRemaining, 0)
        await assert.rejects(
          () => jana(kongsiB.id, 'PANTAS_GENERATED'),
          (err: unknown) => err instanceof QuotaError && err.code === 'QUOTA_EXCEEDED',
        )
        await assert.rejects(
          () => jana(kongsiB.id, 'SET_GENERATED'),
          (err: unknown) => err instanceof QuotaError && err.code === 'QUOTA_EXCEEDED',
        )

        // PDF akaun A tidak memotong kuota PDF akaun B
        await jana(kongsiA.id, 'PDF_GENERATED')
        const bPdf = await getUserQuotaStatus(kongsiB.id, new Date(), {
          deviceToken: signature.deviceToken,
          fingerprint: signature.fingerprint,
        })
        assert.equal(bPdf.pdfUsed, 0)
        assert.equal(bPdf.pdfRemaining, 3)
        const { quota: bSelepasPdf } = await jana(kongsiB.id, 'PDF_GENERATED')
        assert.equal(bSelepasPdf.pdfUsed, 1)

        // Akaun ke-3 pada peranti sama (walaupun token baharu) disekat; transaksi rollback.
        await assert.rejects(
          () => jana(kongsiC.id, 'PANTAS_GENERATED', `kongsi-baharu-${tag}`),
          (err: unknown) =>
            err instanceof QuotaError && err.code === 'DEVICE_CAP_REACHED' && err.status === 403,
        )
        assert.equal(await prisma.userDevice.count({ where: { userId: kongsiC.id } }), 0)
        assert.equal(await prisma.usageEvent.count({ where: { userId: kongsiC.id } }), 0)
      } finally {
        await prisma.user.deleteMany({ where: { email: { in: emails } } })
      }
    }

    // 8. Akaun admin tidak terikat peranti dan tanpa had (PANTAS/SET/PDF).
    {
      const tag = `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`
      const emails = ['admin', 'biasa1', 'biasa2'].map((s) => `ujian-admin-${tag}-${s}@smartbank.local`)
      const signature = {
        deviceToken: `admin-kongsi-${tag}`,
        fingerprint: crypto.randomUUID().replaceAll('-', '').padEnd(32, '0').slice(0, 32),
        ipAddress: '203.0.113.10',
      }
      try {
        const [admin, biasa1, biasa2] = await Promise.all([
          prisma.user.create({
            data: { email: emails[0]!, name: 'Ujian Admin', plan: 'PERCUMA', role: 'ADMIN' },
          }),
          prisma.user.create({
            data: { email: emails[1]!, name: 'Ujian Biasa 1', plan: 'PERCUMA' },
          }),
          prisma.user.create({
            data: { email: emails[2]!, name: 'Ujian Biasa 2', plan: 'PERCUMA' },
          }),
        ])
        const jana = (
          userId: string,
          action: 'PANTAS_GENERATED' | 'SET_GENERATED' | 'PDF_GENERATED',
        ) => {
          let planUsed: string | null = null
          return consumeQuotaAndRun(
            {
              userId,
              action,
              deviceToken: signature.deviceToken,
              fingerprint: signature.fingerprint,
              ipAddress: signature.ipAddress,
            },
            async (_tx, plan) => {
              planUsed = plan
              return { result: 1, refId: `admin-${action}` }
            },
          ).then((out) => ({ ...out, planUsed }))
        }

        // Dua akaun biasa pada peranti yang sama (had 2 akaun/peranti, kuota PERCUMA dikongsi).
        await jana(biasa1.id, 'PANTAS_GENERATED')
        await jana(biasa1.id, 'PANTAS_GENERATED')
        await jana(biasa2.id, 'PANTAS_GENERATED')
        await assert.rejects(
          () => jana(biasa2.id, 'PANTAS_GENERATED'),
          (err: unknown) => err instanceof QuotaError && err.code === 'QUOTA_EXCEEDED',
        )

        const statusAdmin = await getUserQuotaStatus(admin.id, new Date(), {
          deviceToken: signature.deviceToken,
          fingerprint: signature.fingerprint,
        })
        assert.equal(statusAdmin.plan, 'MAX')
        assert.equal(statusAdmin.unlimited, true)
        assert.equal(statusAdmin.pantasUsed, 0)
        assert.equal(statusAdmin.pantasRemaining, 9)
        assert.equal(statusAdmin.setRemaining, 6)
        assert.equal(statusAdmin.pdfLimit, null)
        assert.equal(statusAdmin.pdfRemaining, null)

        for (const action of [
          'PANTAS_GENERATED',
          'PANTAS_GENERATED',
          'PANTAS_GENERATED',
          'PANTAS_GENERATED',
          'SET_GENERATED',
          'SET_GENERATED',
          'SET_GENERATED',
          'PDF_GENERATED',
          'PDF_GENERATED',
          'PDF_GENERATED',
          'PDF_GENERATED',
        ] as const) {
          const { quota, planUsed } = await jana(admin.id, action)
          assert.equal(quota.unlimited, true)
          assert.equal(planUsed, 'MAX')
        }
        assert.equal(await prisma.userDevice.count({ where: { userId: admin.id } }), 0)
        assert.equal(await prisma.usageEvent.count({ where: { userId: admin.id } }), 0)
      } finally {
        await prisma.user.deleteMany({ where: { email: { in: emails } } })
      }
    }

    // 9. Cooldown nyahpaut peranti 120 jam: peranti dinyahpaut masih memegang slot
    //    dan pautan semula ditolak sehingga cooldown tamat.
    {
      const tag = `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`
      const email = `ujian-cooldown-${tag}@smartbank.local`
      try {
        const cu = await prisma.user.create({
          data: {
            email,
            name: 'Ujian Cooldown',
            plan: 'MAX',
            planStartedAt: new Date(),
            planExpiresAt: new Date(Date.now() + 30 * 86400 * 1000),
          },
        })
        const jana = (deviceToken: string, now?: Date) =>
          consumeQuotaAndRun(
            {
              userId: cu.id,
              action: 'PDF_GENERATED',
              deviceToken,
              fingerprint: createHash('sha256').update(`${tag}-${deviceToken}`).digest('hex').slice(0, 32),
              ipAddress: '203.0.113.10',
              now,
            },
            async () => ({ result: 1 }),
          )
        await jana('cd-1')
        await jana('cd-2')
        await jana('cd-3')
        await prisma.userDevice.update({
          where: { userId_deviceToken: { userId: cu.id, deviceToken: 'cd-1' } },
          data: { revokedAt: new Date() },
        })
        await assert.rejects(
          () => jana('cd-4'),
          (err: unknown) => err instanceof QuotaError && err.code === 'DEVICE_CAP_REACHED',
        )
        await assert.rejects(
          () => jana('cd-1'),
          (err: unknown) =>
            err instanceof QuotaError &&
            err.code === 'DEVICE_CAP_REACHED' &&
            err.message.includes('cooldown'),
        )
        await prisma.userDevice.update({
          where: { userId_deviceToken: { userId: cu.id, deviceToken: 'cd-1' } },
          data: { revokedAt: new Date(Date.now() - 121 * 3600 * 1000) },
        })
        await jana('cd-4')
        const active = await prisma.userDevice.count({
          where: { userId: cu.id, revokedAt: null },
        })
        assert.equal(active, 3)
      } finally {
        await prisma.user.deleteMany({ where: { email } })
      }
    }

    // 10. Approve bayaran atomik: dua updateMany serentak pada PENDING yang sama
    //     hanya satu berjaya (count 1) dan satu lagi count 0 (409 di route).
    {
      const tag = `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`
      const email = `ujian-bayaran-${tag}@smartbank.local`
      try {
        const bu = await prisma.user.create({
          data: { email, name: 'Ujian Bayaran', plan: 'PERCUMA' },
        })
        const payment = await prisma.paymentSubmission.create({
          data: {
            userId: bu.id,
            plan: 'PRO',
            amountSen: 500,
            transactionRef: `UJIAN-${tag}`,
          },
        })
        const [a, b] = await Promise.all([
          prisma.paymentSubmission.updateMany({
            where: { id: payment.id, status: 'PENDING' },
            data: { status: 'APPROVED', reviewedBy: 'ujian', reviewedAt: new Date() },
          }),
          prisma.paymentSubmission.updateMany({
            where: { id: payment.id, status: 'PENDING' },
            data: { status: 'APPROVED', reviewedBy: 'ujian', reviewedAt: new Date() },
          }),
        ])
        assert.deepEqual([a.count, b.count].sort(), [0, 1])
        const final = await prisma.paymentSubmission.findUniqueOrThrow({ where: { id: payment.id } })
        assert.equal(final.status, 'APPROVED')
      } finally {
        await prisma.user.deleteMany({ where: { email } })
      }
    }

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
