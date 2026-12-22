import assert from 'node:assert/strict'
import { computeQuotaSummary, getEffectivePlan } from '../lib/quota'
import { buildR2Url } from '../lib/r2'
import { searchChapterKeywords } from '../lib/kamus'
import { isQuestionEligible, selectQuestionsForSet, type QuestionCandidate } from '../lib/set-generator'
import { zumAwalLebarPenuh } from '../lib/imej-zum'

const NOW = new Date('2026-12-22T12:00:00.000Z')
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3600 * 1000)

// --- 12 Kes Tepi Kuota Tetingkap Bergerak ---
{
  // 1. Akaun baharu percuma: 0 acara -> baki penuh 5 set, 3 PDF
  const s1 = computeQuotaSummary({ plan: 'PERCUMA', events: [], now: NOW })
  assert.equal(s1.setRemaining, 5)
  assert.equal(s1.pdfRemaining, 3)
  assert.equal(s1.resetAt, null)

  // 2. 5 set dalam 95 jam terakhir -> baki 0
  const s2 = computeQuotaSummary({
    plan: 'PERCUMA',
    events: Array.from({ length: 5 }, (_, i) => ({ action: 'SET_GENERATED' as const, createdAt: hoursAgo(i * 10 + 1) })),
    now: NOW,
  })
  assert.equal(s2.setUsed, 5)
  assert.equal(s2.setRemaining, 0)

  // 3. Acara tepat 96 jam lalu (sempadan inklusif >= windowStart) masih dikira
  const s3 = computeQuotaSummary({
    plan: 'PERCUMA',
    events: [{ action: 'PDF_GENERATED', createdAt: hoursAgo(96) }],
    now: NOW,
  })
  assert.equal(s3.pdfUsed, 1)
  assert.equal(s3.pdfRemaining, 2)

  // 4. Acara 96.01 jam lalu gugur daripada tetingkap bergerak
  const s4 = computeQuotaSummary({
    plan: 'PERCUMA',
    events: [{ action: 'PDF_GENERATED', createdAt: new Date(hoursAgo(96).getTime() - 1000) }],
    now: NOW,
  })
  assert.equal(s4.pdfUsed, 0)
  assert.equal(s4.pdfRemaining, 3)

  // 5. Campur acara lama (>96j) dan baru (<96j)
  const s5 = computeQuotaSummary({
    plan: 'PERCUMA',
    events: [
      { action: 'SET_GENERATED', createdAt: hoursAgo(120) },
      { action: 'SET_GENERATED', createdAt: hoursAgo(100) },
      { action: 'SET_GENERATED', createdAt: hoursAgo(48) },
      { action: 'PDF_GENERATED', createdAt: hoursAgo(97) },
      { action: 'PDF_GENERATED', createdAt: hoursAgo(12) },
    ],
    now: NOW,
  })
  assert.equal(s5.setUsed, 1)
  assert.equal(s5.setRemaining, 4)
  assert.equal(s5.pdfUsed, 1)
  assert.equal(s5.pdfRemaining, 2)

  // 6. Acara PDF penuh 3/3 tidak menghalang baki set 5/5
  const s6 = computeQuotaSummary({
    plan: 'PERCUMA',
    events: [
      { action: 'PDF_GENERATED', createdAt: hoursAgo(1) },
      { action: 'PDF_GENERATED', createdAt: hoursAgo(2) },
      { action: 'PDF_GENERATED', createdAt: hoursAgo(3) },
    ],
    now: NOW,
  })
  assert.equal(s6.pdfRemaining, 0)
  assert.equal(s6.setRemaining, 5)

  // 7. Acara masa depan (clock skew) tidak masuk tetingkap <= now
  const s7 = computeQuotaSummary({
    plan: 'PERCUMA',
    events: [{ action: 'SET_GENERATED', createdAt: hoursAgo(-2) }],
    now: NOW,
  })
  assert.equal(s7.setUsed, 0)

  // 8. Pelan RM5 guna tetingkap 24 jam (10 set / 30 PDF)
  const s8 = computeQuotaSummary({
    plan: 'RM5',
    planExpiresAt: hoursAgo(-240),
    events: [
      { action: 'SET_GENERATED', createdAt: hoursAgo(25) },
      { action: 'SET_GENERATED', createdAt: hoursAgo(5) },
    ],
    now: NOW,
  })
  assert.equal(s8.plan, 'RM5')
  assert.equal(s8.setUsed, 1)
  assert.equal(s8.setRemaining, 9)
  assert.equal(s8.pdfLimit, 30)

  // 9. Pelan RM10 aktif: 30 set / 60 PDF / 24 jam
  const s9 = computeQuotaSummary({
    plan: 'RM10',
    planExpiresAt: hoursAgo(-100),
    events: [{ action: 'PDF_GENERATED', createdAt: hoursAgo(2) }],
    now: NOW,
  })
  assert.equal(s9.plan, 'RM10')
  assert.equal(s9.setLimit, 30)
  assert.equal(s9.pdfRemaining, 59)

  // 10. Pelan RM10 tamat tempoh jatuh balik kepada PERCUMA
  const s10 = computeQuotaSummary({
    plan: 'RM10',
    planExpiresAt: hoursAgo(1),
    events: [{ action: 'SET_GENERATED', createdAt: hoursAgo(50) }],
    now: NOW,
  })
  assert.equal(s10.plan, 'PERCUMA')
  assert.equal(s10.setLimit, 5)
  assert.equal(s10.setUsed, 1)

  // 11. Pelan tamat tepat pada NOW dianggap tamat (<= now)
  assert.equal(getEffectivePlan('RM5', NOW, NOW), 'PERCUMA')

  // 12. Pengiraan resetAt menunjuk tepat windowHours selepas acara paling awal aktif
  const oldest = hoursAgo(20)
  const s12 = computeQuotaSummary({
    plan: 'PERCUMA',
    events: [
      { action: 'SET_GENERATED', createdAt: oldest },
      { action: 'SET_GENERATED', createdAt: hoursAgo(2) },
    ],
    now: NOW,
  })
  assert.equal(s12.resetAt?.getTime(), oldest.getTime() + 96 * 3600 * 1000)
}

// --- Semakan R2 URL encoding ---
{
  const url = buildR2Url('bank/imej-potong/edu/3428-kertas-1/edu-3428-kertas-1#10.jpg')
  assert.ok(url?.endsWith('/bank/imej-potong/edu/3428-kertas-1/edu-3428-kertas-1%2310.jpg'))
  const urlSpace = buildR2Url('bank/imej-potong/spmpaper/2024 Kedah Matematik K1/2024 Kedah Matematik K1#1.jpg')
  assert.ok(urlSpace?.includes('2024%20Kedah%20Matematik%20K1%231.jpg'))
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

  const bercampurQ = mkQ('q-mix', 'subjektif', 'T5-B2', 6, {
    babSampingan: ['T4-B1'],
    bercampur: true,
  })
  assert.equal(
    isQuestionEligible(bercampurQ, { selectedBabs: ['T5-B2'], jenis: 'subjektif' }),
    false,
  )
  assert.equal(
    isQuestionEligible(bercampurQ, { selectedBabs: ['T5-B2', 'T4-B1'], jenis: 'subjektif' }),
    true,
  )

  const pool: QuestionCandidate[] = [
    ...Array.from({ length: 25 }, (_, i) => mkQ(`o-${i}`, 'objektif', 'T4-B1', 1)),
    ...Array.from({ length: 12 }, (_, i) => mkQ(`s-${i}`, 'subjektif', 'T4-B1', 10)),
  ]
  const campurSet = selectQuestionsForSet(pool, {
    mode: 'SET',
    jenis: 'campur',
    selectedBabs: ['T4-B1'],
    rng: () => 0.1,
  })
  const objCount = campurSet.items.filter((q) => q.jenis === 'objektif').length
  assert.equal(objCount, 20)
  assert.equal(campurSet.jumlahMarkah, 100)
}

// --- Zum awal paparan penuh: lebar penuh, tidak melebihi saiz asal imej ---
{
  assert.equal(zumAwalLebarPenuh(782, 390), 390 / 782)
  assert.equal(zumAwalLebarPenuh(1200, 390), 390 / 1200)
  assert.equal(zumAwalLebarPenuh(300, 390), 1)
  assert.equal(zumAwalLebarPenuh(0, 390), 1)
}

console.log('Semua ujian unit teras (12 kes tepi kuota, R2, kamus, bercampur, set-generator, zum) LULUS!')
