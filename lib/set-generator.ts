import type { AnswerStatus, MissingReason, QuestionKind, SetKind, SetMode } from '@prisma/client'

export type QuestionCandidate = {
  id: string
  kertas: string
  paparanKertas: string
  sumber: string
  tahun: number | null
  negeri: string | null
  nomborSoalan: number | null
  jenis: QuestionKind
  babUtama: string
  babSampingan: string[]
  markah: number
  jawapanStatus: AnswerStatus
  jawapanHuruf: string | null
  puncaTiada: MissingReason | null
  imejKey: string
  skemaKey: string | null
  bercampur: boolean
}

export type GenerationOptions = {
  mode: SetMode
  jenis: SetKind
  selectedBabs: string[]
  hanyaSkema?: boolean
  rng?: () => number
}

export type GeneratedSelection = {
  items: QuestionCandidate[]
  sasaranMarkah: number | null
  jumlahMarkah: number
  notaTambahan: string | null
}

function shuffleWithRng<T>(items: T[], rng: () => number): T[] {
  const arr = [...items]
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[arr[i], arr[j]] = [arr[j], arr[i]]
  }
  return arr
}

export function isQuestionEligible(
  q: QuestionCandidate,
  opts: Pick<GenerationOptions, 'selectedBabs' | 'jenis' | 'hanyaSkema'>,
): boolean {
  const babSet = new Set(opts.selectedBabs)
  if (!babSet.has(q.babUtama)) return false

  if (opts.jenis !== 'campur' && q.jenis !== opts.jenis) return false
  if (opts.hanyaSkema && q.jawapanStatus !== 'ada_skema') return false

  return true
}

function takeBalancedByChapter(
  pool: QuestionCandidate[],
  selectedBabs: string[],
  maxCount: number,
  rng: () => number,
): QuestionCandidate[] {
  const buckets = new Map<string, QuestionCandidate[]>()
  for (const bab of selectedBabs) buckets.set(bab, [])
  for (const q of shuffleWithRng(pool, rng)) {
    const list = buckets.get(q.babUtama)
    if (list) list.push(q)
  }

  const picked: QuestionCandidate[] = []
  let roundProgress = true
  while (picked.length < maxCount && roundProgress) {
    roundProgress = false
    for (const bab of selectedBabs) {
      if (picked.length >= maxCount) break
      const bucket = buckets.get(bab)
      if (bucket && bucket.length > 0) {
        picked.push(bucket.shift()!)
        roundProgress = true
      }
    }
  }
  return picked
}

function pickUpToTargetMarks(
  candidates: QuestionCandidate[],
  targetMarks: number,
): { picked: QuestionCandidate[]; totalMarks: number; overflowed: boolean } {
  const picked: QuestionCandidate[] = []
  let totalMarks = 0
  let overflowed = false

  // Utamakan soalan subjektif yang mempunyai nilai markah tercetak (> 0) dahulu.
  const ordered = [
    ...candidates.filter((q) => q.markah > 0),
    ...candidates.filter((q) => q.markah <= 0),
  ]

  for (const q of ordered) {
    if (totalMarks >= targetMarks) break
    const effMark = q.jenis === 'objektif' ? 1 : q.markah > 0 ? q.markah : 4
    picked.push(q)
    totalMarks += effMark
    if (totalMarks > targetMarks) {
      overflowed = true
      break
    }
  }

  return { picked, totalMarks, overflowed }
}

export function selectQuestionsForSet(
  allQuestions: QuestionCandidate[],
  opts: GenerationOptions,
): GeneratedSelection {
  const rng = opts.rng ?? Math.random
  const pool = allQuestions.filter((q) => isQuestionEligible(q, opts))

  if (opts.mode === 'PANTAS') {
    const jumlahBab = opts.selectedBabs.length
    if (jumlahBab < 1 || jumlahBab > 3) {
      throw new Error('Soalan Pantas hanya untuk 1–3 bab.')
    }

    // Taburan tetap ikut bilangan bab dan urutan pilihan pengguna.
    const agihan =
      opts.jenis === 'objektif'
        ? { objektif: jumlahBab === 1 ? [9] : jumlahBab === 2 ? [4, 5] : [3, 3, 3], subjektif: [0, 0, 0] }
        : opts.jenis === 'subjektif'
          ? { objektif: [0, 0, 0], subjektif: jumlahBab === 1 ? [3] : jumlahBab === 2 ? [1, 2] : [1, 1, 1] }
          : jumlahBab === 1
            ? { objektif: [3], subjektif: [2] }
            : jumlahBab === 2
              ? { objektif: [2, 1], subjektif: [1, 1] }
              : { objektif: [0, 0, 3], subjektif: [1, 1, 0] }

    const picked: QuestionCandidate[] = []
    opts.selectedBabs.forEach((bab, i) => {
      const babPool = shuffleWithRng(
        pool.filter((q) => q.babUtama === bab),
        rng,
      )
      const subj = babPool
        .filter((q) => q.jenis === 'subjektif')
        .slice(0, agihan.subjektif[i] ?? 0)
      const obj = babPool
        .filter((q) => q.jenis === 'objektif')
        .slice(0, agihan.objektif[i] ?? 0)
      picked.push(...subj, ...obj)
    })

    const jangkaan =
      agihan.objektif.reduce((a, b) => a + b, 0) + agihan.subjektif.reduce((a, b) => a + b, 0)
    const total = picked.reduce((acc, q) => acc + (q.jenis === 'objektif' ? 1 : q.markah), 0)
    const nota =
      picked.length > 0 && picked.length < jangkaan
        ? `Stok bab terpilih hanya ${picked.length} daripada ${jangkaan} soalan yang diminta.`
        : null
    return {
      items: picked,
      sasaranMarkah: null,
      jumlahMarkah: total,
      notaTambahan: nota,
    }
  }

  // Mode SET:
  if (opts.jenis === 'objektif') {
    const objPool = pool.filter((q) => q.jenis === 'objektif')
    const picked = takeBalancedByChapter(objPool, opts.selectedBabs, 40, rng)
    const nota =
      picked.length < 40 && picked.length > 0
        ? `Hanya ${picked.length} soalan objektif tersedia bagi pilihan ini (sasaran 40 soalan).`
        : null
    return {
      items: picked,
      sasaranMarkah: 40,
      jumlahMarkah: picked.length,
      notaTambahan: nota,
    }
  }

  if (opts.jenis === 'subjektif') {
    const subjPool = shuffleWithRng(
      pool.filter((q) => q.jenis === 'subjektif'),
      rng,
    )
    const { picked, totalMarks, overflowed } = pickUpToTargetMarks(subjPool, 100)
    let nota: string | null = null
    if (overflowed) {
      nota = `Soalan ditambah untuk melengkapkan markah — jumlah ${totalMarks} markah.`
    } else if (totalMarks > 0 && totalMarks < 100) {
      nota = `Stok bab terpilih mempunyai ${totalMarks} markah daripada sasaran 100 markah.`
    }
    return {
      items: picked,
      sasaranMarkah: 100,
      jumlahMarkah: totalMarks,
      notaTambahan: nota,
    }
  }

  // Mode SET + jenis 'campur': 30 objektif + subjektif untuk 70 markah.
  const objPool = pool.filter((q) => q.jenis === 'objektif')
  const pickedObj = takeBalancedByChapter(objPool, opts.selectedBabs, 30, rng)
  const subjPool = shuffleWithRng(
    pool.filter((q) => q.jenis === 'subjektif'),
    rng,
  )
  const subjRes = pickUpToTargetMarks(subjPool, 70)
  const totalMarks = pickedObj.length + subjRes.totalMarks
  const combined = [...pickedObj, ...subjRes.picked]

  let nota: string | null = null
  if (subjRes.overflowed) {
    nota = `Soalan ditambah untuk melengkapkan markah — jumlah ${totalMarks} markah.`
  } else if (combined.length > 0 && totalMarks < 100) {
    nota = `Stok bab terpilih mempunyai ${totalMarks} markah daripada sasaran 100 markah.`
  }

  return {
    items: combined,
    sasaranMarkah: 100,
    jumlahMarkah: totalMarks,
    notaTambahan: nota,
  }
}
