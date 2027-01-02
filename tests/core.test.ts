import assert from 'node:assert/strict'
import { computeQuotaSummary, getEffectivePlan, isAdminEmail, isAdminUser, QuotaError } from '../lib/quota'
import { PLAN_POLICIES } from '../lib/config'
import { buildImejUrl, buildPdfManifest, R2_PDF_MANIFEST_EXPIRY_SECONDS, signedR2GetUrl } from '../lib/r2'
import { searchChapterKeywords } from '../lib/kamus'
import { isQuestionEligible, selectQuestionsForSet, type QuestionCandidate } from '../lib/set-generator'
import { zumAwalLebarPenuh } from '../lib/imej-zum'
import { formatWaktuMY } from '../lib/format'
import {
  pdfProgressTotals,
  pdfRowState,
  pickCutRow,
  getImageDimensions,
  triggerDownload,
  type PdfProgress,
} from '../lib/pdf-browser'
import { formatAdminPaymentDm, signQrToken, verifyQrToken } from '../lib/telegram'
import { normalisasiSubjek, sudahLihatPengenalan, susunanSenarai } from '../lib/subjek'

const NOW = new Date('2026-12-23T12:00:00.000Z')
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3600 * 1000)
const hoursAhead = (h: number) => new Date(NOW.getTime() + h * 3600 * 1000)

// --- Kuota: 3 kaunter, had 3 pelan, reset tetap ---
{
  // 1. Akaun baharu PERCUMA: pantas 3, set 2, PDF 3, reset 5 hari dari tarikh akaun
  const created = new Date(NOW.getTime() - 1000)
  const s1 = computeQuotaSummary({
    plan: 'PERCUMA',
    accountCreatedAt: created,
    events: [],
    now: NOW,
  })
  assert.equal(s1.pantasLimit, 3)
  assert.equal(s1.pantasRemaining, 3)
  assert.equal(s1.setLimit, 2)
  assert.equal(s1.setRemaining, 2)
  assert.equal(s1.pdfLimit, 3)
  assert.equal(s1.pdfRemaining, 3)
  assert.equal(s1.resetAt?.getTime(), created.getTime() + 120 * 3600 * 1000)

  // 2. Had PRO 6 pantas / 4 set / 5 PDF, reset 48 jam
  const proStart = hoursAgo(1)
  const s2 = computeQuotaSummary({
    plan: 'PRO',
    planStartedAt: proStart,
    planExpiresAt: hoursAhead(24 * 30),
    events: [
      ...Array.from({ length: 6 }, () => ({ action: 'PANTAS_GENERATED' as const, createdAt: hoursAgo(0.5) })),
      ...Array.from({ length: 4 }, () => ({ action: 'SET_GENERATED' as const, createdAt: hoursAgo(0.5) })),
      ...Array.from({ length: 5 }, () => ({ action: 'PDF_GENERATED' as const, createdAt: hoursAgo(0.5) })),
    ],
    now: NOW,
  })
  assert.equal(s2.plan, 'PRO')
  assert.equal(s2.pantasUsed, 6)
  assert.equal(s2.pantasRemaining, 0)
  assert.equal(s2.setLimit, 4)
  assert.equal(s2.setRemaining, 0)
  assert.equal(s2.pdfLimit, 5)
  assert.equal(s2.pdfRemaining, 0)
  assert.equal(s2.resetAt?.getTime(), proStart.getTime() + 48 * 3600 * 1000)

  // 3. MAX 9 pantas / 6 set / PDF tanpa had, reset 24 jam
  const maxStart = hoursAgo(1)
  const s3 = computeQuotaSummary({
    plan: 'MAX',
    planStartedAt: maxStart,
    planExpiresAt: hoursAhead(24 * 30),
    events: Array.from({ length: 20 }, () => ({
      action: 'PDF_GENERATED' as const,
      createdAt: hoursAgo(0.5),
    })),
    now: NOW,
  })
  assert.equal(s3.pantasLimit, 9)
  assert.equal(s3.setLimit, 6)
  assert.equal(s3.pdfLimit, null)
  assert.equal(s3.pdfRemaining, null)
  assert.equal(s3.resetAt?.getTime(), maxStart.getTime() + 24 * 3600 * 1000)

  // 4. Kaunter PANTAS berasingan daripada SET (tidak campur)
  const s4 = computeQuotaSummary({
    plan: 'PERCUMA',
    accountCreatedAt: hoursAgo(1),
    events: [
      { action: 'PANTAS_GENERATED', createdAt: hoursAgo(0.5) },
      { action: 'PANTAS_GENERATED', createdAt: hoursAgo(0.4) },
      { action: 'SET_GENERATED', createdAt: hoursAgo(0.3) },
    ],
    now: NOW,
  })
  assert.equal(s4.pantasUsed, 2)
  assert.equal(s4.pantasRemaining, 1)
  assert.equal(s4.setUsed, 1)
  assert.equal(s4.setRemaining, 1)

  // 5. Reset tetap ikut tarikh mula pelan, bukan tetingkap bergerak:
  //    PRO bermula 60 jam lalu (48 jam/cycle) -> cycle semasa mula 12 jam lalu.
  const fixedStart = hoursAgo(60)
  const s5 = computeQuotaSummary({
    plan: 'PRO',
    planStartedAt: fixedStart,
    planExpiresAt: hoursAhead(24 * 30),
    events: [
      { action: 'SET_GENERATED', createdAt: hoursAgo(20) }, // cycle lama
      { action: 'SET_GENERATED', createdAt: hoursAgo(5) }, // cycle semasa
    ],
    now: NOW,
  })
  assert.equal(s5.setUsed, 1)
  assert.equal(s5.windowStart.getTime(), fixedStart.getTime() + 48 * 3600 * 1000)
  assert.equal(s5.resetAt?.getTime(), fixedStart.getTime() + 96 * 3600 * 1000)

  // 6. resetAt tidak bergerak walaupun ada acara baharu dalam cycle semasa
  const s6 = computeQuotaSummary({
    plan: 'PRO',
    planStartedAt: fixedStart,
    planExpiresAt: hoursAhead(24 * 30),
    events: [{ action: 'SET_GENERATED', createdAt: hoursAgo(1) }],
    now: NOW,
  })
  assert.equal(s6.resetAt?.getTime(), s5.resetAt?.getTime())

  // 7. PERCUMA: cycle 5 hari ikut tarikh akaun dicipta; acara cycle lama diabaikan
  const createdOld = hoursAgo(130)
  const s7 = computeQuotaSummary({
    plan: 'PERCUMA',
    accountCreatedAt: createdOld,
    events: [
      { action: 'SET_GENERATED', createdAt: hoursAgo(20) }, // sebelum windowSemasa (10 jam)
      { action: 'PDF_GENERATED', createdAt: hoursAgo(2) },
    ],
    now: NOW,
  })
  assert.equal(s7.windowStart.getTime(), createdOld.getTime() + 120 * 3600 * 1000)
  assert.equal(s7.resetAt?.getTime(), createdOld.getTime() + 240 * 3600 * 1000)
  assert.equal(s7.setUsed, 0)
  assert.equal(s7.pdfUsed, 1)
  assert.equal(s7.pdfRemaining, 2)

  // 8. Acara tepat di sempadan windowStart dikira; 1 ms sebelum tidak
  const boundaryStart = hoursAgo(10)
  const s8 = computeQuotaSummary({
    plan: 'PERCUMA',
    accountCreatedAt: hoursAgo(130),
    events: [
      { action: 'PANTAS_GENERATED', createdAt: boundaryStart },
      { action: 'PANTAS_GENERATED', createdAt: new Date(boundaryStart.getTime() - 1) },
    ],
    now: NOW,
  })
  assert.equal(s8.pantasUsed, 1)

  // 9. Acara masa depan tidak dikira
  const s9 = computeQuotaSummary({
    plan: 'PERCUMA',
    accountCreatedAt: hoursAgo(1),
    events: [{ action: 'SET_GENERATED', createdAt: hoursAgo(-1) }],
    now: NOW,
  })
  assert.equal(s9.setUsed, 0)

  // 10. Pelan tamat tepat pada NOW dianggap PERCUMA
  assert.equal(getEffectivePlan('PRO', NOW, NOW), 'PERCUMA')
  assert.equal(getEffectivePlan('MAX', hoursAgo(1), NOW), 'PERCUMA')
  assert.equal(getEffectivePlan('MAX', hoursAhead(1), NOW), 'MAX')

  // 11. Pelan MAX tamat tempoh jatuh ke had PERCUMA
  const s11 = computeQuotaSummary({
    plan: 'MAX',
    planStartedAt: hoursAgo(24 * 40),
    planExpiresAt: hoursAgo(1),
    accountCreatedAt: hoursAgo(1),
    events: [],
    now: NOW,
  })
  assert.equal(s11.plan, 'PERCUMA')
  assert.equal(s11.pantasLimit, 3)
  assert.equal(s11.pdfLimit, 3)

  // 12. Pelan berbayar tanpa planStartedAt guna fallback planExpiresAt - 28 hari
  const expiry = hoursAhead(24 * 28)
  const s12 = computeQuotaSummary({
    plan: 'PRO',
    planExpiresAt: expiry,
    events: [],
    now: NOW,
  })
  assert.equal(s12.windowStart.getTime(), NOW.getTime())
  assert.equal(s12.resetAt?.getTime(), NOW.getTime() + 48 * 3600 * 1000)
}

// --- Semakan URL imej (proxy aplikasi + signed R2 pendek) ---
{
  const url = buildImejUrl('q/1#2', 'soalan', 'set 3')
  assert.equal(url, '/api/imej/q%2F1%232?jenis=soalan&setId=set+3')
  assert.equal(buildImejUrl('q1', 'skema'), '/api/imej/q1?jenis=skema')
  const prev = { id: process.env.R2_ACCESS_KEY_ID, secret: process.env.R2_SECRET_ACCESS_KEY, bucket: process.env.R2_BUCKET, acct: process.env.R2_ACCOUNT_ID, ep: process.env.R2_S3_ENDPOINT }
  process.env.R2_ACCESS_KEY_ID = 'AKIDTEST'
  process.env.R2_SECRET_ACCESS_KEY = 'secret'
  process.env.R2_BUCKET = 'bucket'
  process.env.R2_ACCOUNT_ID = 'acct'
  delete process.env.R2_S3_ENDPOINT
  const signed = signedR2GetUrl('bank/imej-potong/edu/3428#10.jpg', new Date('2026-01-01T00:00:00Z'), 120)
  assert.ok(signed?.startsWith('https://acct.r2.cloudflarestorage.com/bucket/bank/imej-potong/edu/3428%2310.jpg?'))
  assert.ok(signed?.includes('X-Amz-Expires=120'))
  assert.ok(signed?.includes('X-Amz-SignedHeaders=host'))
  assert.ok(signed?.includes('&X-Amz-Signature='))
  const signedParen = signedR2GetUrl('bank/imej-potong/spmtrial/MATEMATIK K2 KELANTAN (YIK)-2026/a#8.jpg', new Date('2026-01-01T00:00:00Z'), 120)
  assert.ok(signedParen?.includes('/bank/imej-potong/spmtrial/MATEMATIK%20K2%20KELANTAN%20%28YIK%29-2026/a%238.jpg?'))
  assert.equal(signedR2GetUrl('', new Date()), null)
  assert.equal(signedR2GetUrl(null), null)
  const manifest = buildPdfManifest(
    [
      { questionId: 'q1', imejKey: 'bank/a#1.jpg', skemaKey: 'bank/a-skema.jpg' },
      { questionId: 'q2', imejKey: 'bank/b.jpg', skemaKey: null },
      { questionId: 'q3', imejKey: null, skemaKey: null },
    ],
    new Date('2026-01-01T00:00:00Z'),
  )
  assert.ok(manifest.q1?.soalan?.includes('X-Amz-Expires=600'))
  assert.ok(manifest.q1?.skema?.includes('X-Amz-Expires=600'))
  assert.ok(manifest.q2?.soalan?.includes('X-Amz-Expires=600'))
  assert.equal(manifest.q2?.skema, undefined)
  assert.equal(manifest.q3, undefined)
  assert.equal(R2_PDF_MANIFEST_EXPIRY_SECONDS, 600)
  delete process.env.R2_ACCESS_KEY_ID
  assert.equal(signedR2GetUrl('x'), null)
  if (prev.id === undefined) delete process.env.R2_ACCESS_KEY_ID; else process.env.R2_ACCESS_KEY_ID = prev.id
  if (prev.secret === undefined) delete process.env.R2_SECRET_ACCESS_KEY; else process.env.R2_SECRET_ACCESS_KEY = prev.secret
  if (prev.bucket === undefined) delete process.env.R2_BUCKET; else process.env.R2_BUCKET = prev.bucket
  if (prev.acct === undefined) delete process.env.R2_ACCOUNT_ID; else process.env.R2_ACCOUNT_ID = prev.acct
  if (prev.ep === undefined) delete process.env.R2_S3_ENDPOINT; else process.env.R2_S3_ENDPOINT = prev.ep
}

// --- Semakan Kamus Bab ---
{
  const res = searchChapterKeywords('matriks')
  assert.equal(res.isUnknown, false)
  assert.ok(res.matches.some((m) => m.kod === 'T5-B2'))

  const unknown = searchChapterKeywords('kalkulus vektor')
  assert.equal(unknown.isUnknown, true)
  assert.equal(unknown.matches.length, 0)
}

// --- Semakan Bercampur & Penjana Set ---
{
  const mkQ = (
    id: string,
    jenis: 'objektif' | 'subjektif',
    babUtama: string,
    markah: number,
    overrides: Partial<QuestionCandidate> = {},
  ): QuestionCandidate => ({
    id,
    kertas: 'spmpaper/2025 Kedah Matematik K1.pdf',
    paparanKertas: '2025 Kedah Matematik K1',
    sumber: 'spmpaper',
    tahun: 2025,
    negeri: 'Kedah',
    nomborSoalan: 1,
    jenis,
    babUtama,
    babSampingan: [],
    markah,
    jawapanStatus: 'ada_skema',
    jawapanHuruf: jenis === 'objektif' ? 'A' : null,
    puncaTiada: null,
    imejKey: 'bank/x.jpg',
    skemaKey: jenis === 'subjektif' ? 'bank/s.jpg' : null,
    bercampur: false,
    ...overrides,
  })

  // Unit bercampur/berbab sampingan layak walaupun bab sampingan tidak dipilih.
  const bercampurQ = mkQ('q-mix', 'subjektif', 'T5-B2', 6, {
    babSampingan: ['T4-B1'],
    bercampur: true,
  })
  assert.equal(
    isQuestionEligible(bercampurQ, { selectedBabs: ['T5-B2'], jenis: 'subjektif' }),
    true,
  )
  assert.equal(
    isQuestionEligible(bercampurQ, { selectedBabs: ['T5-B2', 'T4-B1'], jenis: 'subjektif' }),
    true,
  )
  // Hanya babUtama ditapis.
  assert.equal(
    isQuestionEligible(bercampurQ, { selectedBabs: ['T4-B1'], jenis: 'subjektif' }),
    false,
  )

  // SET campur: 30 objektif + subjektif untuk 70 markah = 100 markah.
  const pool: QuestionCandidate[] = [
    ...Array.from({ length: 35 }, (_, i) => mkQ(`o-${i}`, 'objektif', 'T4-B1', 1)),
    ...Array.from({ length: 10 }, (_, i) => mkQ(`s-${i}`, 'subjektif', 'T4-B1', 10)),
  ]
  const campurSet = selectQuestionsForSet(pool, {
    mode: 'SET',
    jenis: 'campur',
    selectedBabs: ['T4-B1'],
    rng: () => 0.1,
  })
  const objCount = campurSet.items.filter((q) => q.jenis === 'objektif').length
  const subjMarks = campurSet.items
    .filter((q) => q.jenis === 'subjektif')
    .reduce((a, q) => a + q.markah, 0)
  assert.equal(objCount, 30)
  assert.equal(subjMarks, 70)
  assert.equal(campurSet.jumlahMarkah, 100)
  assert.equal(campurSet.notaTambahan, null)

  // PANTAS: 1–3 bab, taburan tetap ikut urutan pilihan pengguna.
  const pPool: QuestionCandidate[] = ['T5-B1', 'T5-B2', 'T5-B3'].flatMap((bab) => [
    ...Array.from({ length: 12 }, (_, i) => mkQ(`${bab}-o-${i}`, 'objektif', bab, 1)),
    ...Array.from({ length: 6 }, (_, i) => mkQ(`${bab}-s-${i}`, 'subjektif', bab, 10)),
  ])
  const pantas = (
    jenis: 'objektif' | 'subjektif' | 'campur',
    babs: string[],
    src: QuestionCandidate[] = pPool,
  ) =>
    selectQuestionsForSet(src, {
      mode: 'PANTAS',
      jenis,
      selectedBabs: babs,
      rng: () => 0.1,
    })

  const objs = (items: QuestionCandidate[], bab: string) =>
    items.filter((q) => q.babUtama === bab && q.jenis === 'objektif').length
  const subjs = (items: QuestionCandidate[], bab: string) =>
    items.filter((q) => q.babUtama === bab && q.jenis === 'subjektif').length

  // objektif: 1 bab=9; 2 bab=4+5; 3 bab=3+3+3
  assert.deepEqual([objs(pantas('objektif', ['T5-B1']).items, 'T5-B1')], [9])
  const p2 = pantas('objektif', ['T5-B3', 'T5-B1']).items
  assert.deepEqual([objs(p2, 'T5-B3'), objs(p2, 'T5-B1')], [4, 5])
  const p3 = pantas('objektif', ['T5-B1', 'T5-B2', 'T5-B3']).items
  assert.deepEqual(p3.length, 9)
  for (const bab of ['T5-B1', 'T5-B2', 'T5-B3']) assert.equal(objs(p3, bab), 3)

  // subjektif: 1 bab=3; 2 bab=1+2; 3 bab=1+1+1
  assert.deepEqual([subjs(pantas('subjektif', ['T5-B2']).items, 'T5-B2')], [3])
  const s2 = pantas('subjektif', ['T5-B3', 'T5-B1']).items
  assert.deepEqual([subjs(s2, 'T5-B3'), subjs(s2, 'T5-B1')], [1, 2])
  const s3 = pantas('subjektif', ['T5-B1', 'T5-B2', 'T5-B3']).items
  for (const bab of ['T5-B1', 'T5-B2', 'T5-B3']) assert.equal(subjs(s3, bab), 1)

  // campur: 1 bab=3 obj+2 subj; 2 bab=bab1 2 obj+1 subj, bab2 1 obj+1 subj;
  //        3 bab=bab1 1 subj, bab2 1 subj, bab3 3 obj
  const m1 = pantas('campur', ['T5-B1']).items
  assert.deepEqual([objs(m1, 'T5-B1'), subjs(m1, 'T5-B1')], [3, 2])
  const m2 = pantas('campur', ['T5-B1', 'T5-B2']).items
  assert.deepEqual(
    [objs(m2, 'T5-B1'), subjs(m2, 'T5-B1'), objs(m2, 'T5-B2'), subjs(m2, 'T5-B2')],
    [2, 1, 1, 1],
  )
  const m3 = pantas('campur', ['T5-B1', 'T5-B2', 'T5-B3']).items
  assert.deepEqual(
    [
      objs(m3, 'T5-B1'),
      subjs(m3, 'T5-B1'),
      objs(m3, 'T5-B2'),
      subjs(m3, 'T5-B2'),
      objs(m3, 'T5-B3'),
      subjs(m3, 'T5-B3'),
    ],
    [0, 1, 0, 1, 3, 0],
  )

  // Stok tak cukup: ambil semua yang ada + nota kekurangan.
  const kurangPool = [
    ...Array.from({ length: 2 }, (_, i) => mkQ(`k-o-${i}`, 'objektif', 'T5-B1', 1)),
  ]
  const kurang = pantas('objektif', ['T5-B1'], kurangPool)
  assert.equal(kurang.items.length, 2)
  assert.ok(kurang.notaTambahan?.includes('2 daripada 9'))

  // SET campur stok tak cukup: ambil semua yang ada + nota kekurangan.
  const kurangSet = selectQuestionsForSet(
    [
      ...Array.from({ length: 10 }, (_, i) => mkQ(`ks-o-${i}`, 'objektif', 'T4-B1', 1)),
      ...Array.from({ length: 12 }, (_, i) => mkQ(`ks-s-${i}`, 'subjektif', 'T4-B1', 10)),
    ],
    { mode: 'SET', jenis: 'campur', selectedBabs: ['T4-B1'], rng: () => 0.1 },
  )
  assert.equal(kurangSet.items.filter((q) => q.jenis === 'objektif').length, 10)
  assert.equal(kurangSet.jumlahMarkah, 80)
  assert.ok(kurangSet.notaTambahan?.includes('80 markah'))
}

// --- Zum awal paparan penuh: lebar penuh, tidak melebihi saiz asal imej ---
{
  assert.equal(zumAwalLebarPenuh(782, 390), 390 / 782)
  assert.equal(zumAwalLebarPenuh(1200, 390), 390 / 1200)
  assert.equal(zumAwalLebarPenuh(300, 390), 1)
  assert.equal(zumAwalLebarPenuh(0, 390), 1)
}

// --- Waktu MY, token QR Telegram HMAC, DM admin ---
{
  assert.equal(formatWaktuMY(new Date('2026-12-24T06:15:00.000Z')), '24 Dis 2026, 2:15 petang')
  const secret = 'ujian-rahsia'
  const token = signQrToken({ userId: 'u1', plan: 'PRO', exp: 2000 }, secret)
  assert.deepEqual(verifyQrToken(token, secret, 1000), { userId: 'u1', plan: 'PRO', exp: 2000 })
  assert.equal(verifyQrToken(token, secret, 2000), null)
  assert.equal(verifyQrToken(token, 'salah', 1000), null)
  const tampered = `${token.slice(0, 2)}${token[2] === 'A' ? 'B' : 'A'}${token.slice(3)}`
  assert.equal(verifyQrToken(tampered, secret, 1000), null)
  const dm = formatAdminPaymentDm({
    plan: 'MAX',
    amountSen: 800,
    transactionRef: '2612131045ABCD',
    tempat: 'TNG eWallet',
    createdAt: new Date('2026-12-24T06:15:00.000Z'),
    userName: 'Aina',
    userEmail: 'aina@example.com',
  })
  assert.ok(dm.includes('Bayaran baharu menunggu semakan'))
  assert.ok(dm.includes('MAX · RM8'))
  assert.ok(dm.includes('Ref: 2612131045ABCD'))
  assert.ok(dm.includes('Tempat: TNG eWallet'))
  assert.ok(dm.includes('Dihantar: 24 Dis 2026, 2:15 petang'))
}

// --- PDF: potong imej soalan pada jalur putih ---
{
  const scale = 523.28 / 1530
  const pageHeight = 841.89
  // Band besar dekat had halaman diutamakan.
  assert.equal(pickCutRow([{ start: 1500, end: 1810 }], 0, 2186, scale, pageHeight), 1810)
  // Band melintasi had → potong tepat pada had (masih dalam jalur putih).
  assert.equal(pickCutRow([{ start: 2177, end: 2198 }], 0, 2186, scale, pageHeight), 2186)
  // Tiada band langsung → fallback ke had halaman.
  assert.equal(pickCutRow([], 0, 2186, scale, pageHeight), 2186)
  // Band yang memberi slice < 60pt diabaikan.
  assert.equal(pickCutRow([{ start: 40, end: 60 }], 0, 2186, scale, pageHeight), 2186)
  // Ambang slice pertama 180pt: band 154pt ditolak, tetapi diterima untuk sambungan.
  assert.equal(pickCutRow([{ start: 400, end: 450 }], 0, 2186, scale, pageHeight, 180), 2186)
  assert.equal(pickCutRow([{ start: 400, end: 450 }], 0, 2186, scale, pageHeight), 450)
  // Band kecil jauh dari had masih dipilih berbanding potong di tengah kandungan.
  assert.equal(pickCutRow([{ start: 1000, end: 1010 }], 0, 2186, scale, pageHeight), 1010)
  // Band sebelum sourceY diabaikan.
  assert.equal(pickCutRow([{ start: 1000, end: 1010 }], 1500, 4000, scale, pageHeight), 4000)
}

// --- PDF: kiraan dan fasa kemajuan sebenar ---
{
  const items = [
    { jenis: 'objektif' as const, adaSkema: false },
    { jenis: 'subjektif' as const, adaSkema: true },
    { jenis: 'subjektif' as const, adaSkema: false },
  ]
  assert.deepEqual(pdfProgressTotals(items), { soalan: 3, skema: 1 })
  assert.deepEqual(pdfProgressTotals([]), { soalan: 0, skema: 0 })

  const progress = (phase: PdfProgress['phase'], soalanDone = 0, skemaDone = 0): PdfProgress => ({
    phase,
    soalanDone,
    soalanTotal: 3,
    skemaDone,
    skemaTotal: 1,
  })

  // Menyemak kuota: kedua-dua bar menunggu.
  assert.equal(pdfRowState(progress('menyemak'), 'soalan'), 'pending')
  assert.equal(pdfRowState(progress('menyemak'), 'skema'), 'pending')
  // Fasa soalan: Soalan aktif sehingga genap, Skema menunggu.
  assert.equal(pdfRowState(progress('soalan', 0), 'soalan'), 'active')
  assert.equal(pdfRowState(progress('soalan', 2), 'skema'), 'pending')
  // Fasa skema: Soalan siap, Skema aktif sehingga genap.
  assert.equal(pdfRowState(progress('skema', 3, 0), 'soalan'), 'done')
  assert.equal(pdfRowState(progress('skema', 3, 0), 'skema'), 'active')
  // Muat turun: kedua-dua siap.
  assert.equal(pdfRowState(progress('muat-turun', 3, 1), 'soalan'), 'done')
  assert.equal(pdfRowState(progress('muat-turun', 3, 1), 'skema'), 'done')
  // Set tanpa unit skema: bar Skema terus siap (tiada 0/0).
  assert.equal(
    pdfRowState({ phase: 'menyemak', soalanDone: 0, soalanTotal: 2, skemaDone: 0, skemaTotal: 0 }, 'skema'),
    'done',
  )
  // Akaun admin: dikesan melalui ADMIN_EMAILS atau role DB ADMIN.
  const adminList = ['admin@smartbank.local']
  assert.equal(isAdminEmail('ADMIN@SmartBank.Local', adminList), true)
  assert.equal(isAdminEmail('bukan@smartbank.local', adminList), false)
  assert.equal(isAdminEmail(null, adminList), false)
  assert.equal(isAdminUser({ email: 'admin@smartbank.local', role: 'USER' }, adminList), true)
  assert.equal(isAdminUser({ email: 'biasa@smartbank.local', role: 'ADMIN' }, adminList), true)
  assert.equal(isAdminUser({ email: 'biasa@smartbank.local', role: 'USER' }, adminList), false)

  // Subjek laman utama: id tidak sah jatuh ke Matematik; subjek aktif tidak disenaraikan lagi, Matematik di hujung bila subjek lain aktif.
  assert.equal(normalisasiSubjek(undefined), 'matematik')
  assert.equal(normalisasiSubjek('bm'), 'matematik')
  assert.equal(normalisasiSubjek('bahasa-melayu'), 'bahasa-melayu')
  // Kuki pengenalan versi lama (=1, 365 hari) tidak lagi dianggap sudah lihat.
  assert.equal(sudahLihatPengenalan(undefined), false)
  assert.equal(sudahLihatPengenalan('1'), false)
  assert.equal(sudahLihatPengenalan('2'), true)
  assert.deepEqual(
    susunanSenarai('bahasa-melayu').map((s) => s.kod),
    ['BI', 'SEJ', 'PI', 'SAINS', 'MAT'],
  )
  assert.deepEqual(
    susunanSenarai('matematik').map((s) => s.kod),
    ['BM', 'BI', 'SEJ', 'PI', 'SAINS'],
  )
}

// --- Label pelan BM: harga & tempoh 28 hari / 1 hari ---
{
  assert.equal(PLAN_POLICIES.PRO.hargaLabel, 'RM5 / 28 hari')
  assert.equal(PLAN_POLICIES.MAX.hargaLabel, 'RM8 / 28 hari')
  assert.equal(PLAN_POLICIES.PERCUMA.windowLabel, 'reset setiap 5 hari')
  assert.equal(PLAN_POLICIES.PRO.windowLabel, 'reset setiap 2 hari')
  assert.equal(PLAN_POLICIES.MAX.windowLabel, 'reset setiap 1 hari')
  assert.ok(PLAN_POLICIES.MAX.features.includes('9 Soalan Pantas / 1 hari'))

  // STOCK_INSUFFICIENT ialah kod ralat kuota 422 yang berasingan.
  const stockErr = new QuotaError('STOCK_INSUFFICIENT', 'Stok soalan tidak cukup.', 422)
  assert.equal(stockErr.code, 'STOCK_INSUFFICIENT')
  assert.equal(stockErr.status, 422)
}

// --- Dimensi imej dari header bait (PNG/JPEG) tanpa nyahkod bitmap ---
{
  // PNG: tandatangan 8 bait + panjang 4 + 'IHDR' + lebar 4 + tinggi 4 (big-endian).
  const png = new Uint8Array(24)
  png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0)
  png.set([0x49, 0x48, 0x44, 0x52], 12)
  new DataView(png.buffer).setUint32(16, 640, false)
  new DataView(png.buffer).setUint32(20, 480, false)
  assert.deepEqual(getImageDimensions(png.buffer, 'png'), { width: 640, height: 480 })

  // PNG rosak / bukan IHDR -> null (fallback ke createImageBitmap).
  assert.equal(getImageDimensions(new Uint8Array(10).buffer, 'png'), null)
  const pngBad = png.slice()
  pngBad[12] = 0x00
  assert.equal(getImageDimensions(pngBad.buffer, 'png'), null)

  // JPEG: SOI + APP0 (panjang 16) + SOF0 (panjang 17) tinggi 480 lebar 640.
  const jpeg = new Uint8Array([
    0xff, 0xd8,
    0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01,
    0x00, 0x01, 0x00, 0x00,
    0xff, 0xc0, 0x00, 0x11, 0x08, 0x01, 0xe0, 0x02, 0x80, 0x03, 0x01, 0x22, 0x00, 0x02,
    0x11, 0x01, 0x03, 0x11, 0x01,
  ])
  assert.deepEqual(getImageDimensions(jpeg.buffer, 'jpeg'), { width: 640, height: 480 })

  // Bukan JPEG/WebP -> null; triggerDownload selamat dalam Node (tiada document).
  assert.equal(getImageDimensions(new Uint8Array([1, 2, 3, 4]).buffer, 'jpeg'), null)
  assert.equal(getImageDimensions(png.buffer, 'webp'), null)
  assert.equal(triggerDownload(new Uint8Array([1]), 'x.pdf'), undefined)
}

console.log('Semua ujian unit teras (kuota tetap 3 pelan, admin tanpa had, R2, kamus, bab, set-generator, zum, PDF) LULUS!')
