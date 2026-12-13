export type Tingkatan = 4 | 5
export type JenisSoalan = 'objektif' | 'subjektif'
export type JenisJawapan = 'ada_skema' | 'cadangan_sahaja' | 'tiada'
export type PuncaTiada = 'kertas' | 'carian'
export type TypeFilter = 'semua' | JenisSoalan

export type Chapter = {
  kod: string
  nama: string
  tingkatan: Tingkatan
}

export type Question = {
  id: string
  kertas: string
  jenis: JenisSoalan
  babUtama: string
  babSampingan: string[]
  markah: number | null
  halaman: number
  jawapan: JenisJawapan
  /** Dalaman sahaja — di bawah 0.5 papar "tag perlu semakan". */
  keyakinan: number
  /** Diisi hanya apabila jawapan = 'tiada'. */
  puncaTiada?: PuncaTiada
}

export const CHAPTERS: Chapter[] = [
  { kod: 'T4-B1', nama: 'Fungsi dan Persamaan Kuadratik dalam Satu Pemboleh Ubah', tingkatan: 4 },
  { kod: 'T4-B2', nama: 'Asas Nombor', tingkatan: 4 },
  { kod: 'T4-B3', nama: 'Penaakulan Logik', tingkatan: 4 },
  { kod: 'T4-B4', nama: 'Operasi Set', tingkatan: 4 },
  { kod: 'T4-B5', nama: 'Rangkaian dalam Teori Graf', tingkatan: 4 },
  { kod: 'T4-B6', nama: 'Ketaksamaan Linear dalam Dua Pemboleh Ubah', tingkatan: 4 },
  { kod: 'T4-B7', nama: 'Graf Gerakan', tingkatan: 4 },
  { kod: 'T4-B8', nama: 'Sukatan Serakan Data Tak Terkumpul', tingkatan: 4 },
  { kod: 'T4-B9', nama: 'Kebarangkalian Peristiwa Bergabung', tingkatan: 4 },
  { kod: 'T4-B10', nama: 'Matematik Pengguna: Pengurusan Kewangan', tingkatan: 4 },
  { kod: 'T5-B1', nama: 'Ubahan', tingkatan: 5 },
  { kod: 'T5-B2', nama: 'Matriks', tingkatan: 5 },
  { kod: 'T5-B3', nama: 'Matematik Pengguna: Insurans', tingkatan: 5 },
  { kod: 'T5-B4', nama: 'Matematik Pengguna: Percukaian', tingkatan: 5 },
  { kod: 'T5-B5', nama: 'Kekongruenan, Pembesaran dan Gabungan Transformasi', tingkatan: 5 },
  { kod: 'T5-B6', nama: 'Nisbah dan Graf Fungsi Trigonometri', tingkatan: 5 },
  { kod: 'T5-B7', nama: 'Sukatan Serakan Data Terkumpul', tingkatan: 5 },
  { kod: 'T5-B8', nama: 'Pemodelan Matematik', tingkatan: 5 },
]

type Row = [
  id: string,
  kertas: string,
  jenis: JenisSoalan,
  babUtama: string,
  babSampingan: string[],
  markah: number | null,
  halaman: number,
  jawapan: JenisJawapan,
  keyakinan: number,
  puncaTiada?: PuncaTiada,
]

const ROWS: Row[] = [
  ['q01', 'Matematik K1 2021 Melaka', 'objektif', 'T4-B1', [], null, 3, 'ada_skema', 0.92],
  ['q02', 'Matematik K2 2022 Selangor', 'subjektif', 'T4-B1', ['T5-B6'], 5, 4, 'ada_skema', 0.88],
  ['q03', 'Matematik K1 2023 Perak', 'objektif', 'T4-B1', [], null, 2, 'ada_skema', 0.95],
  ['q04', 'Matematik K2 2023 WP Kuala Lumpur', 'subjektif', 'T4-B1', ['T5-B8'], 4, 5, 'cadangan_sahaja', 0.45],
  ['q05', 'Matematik K2 2022 Kedah', 'subjektif', 'T4-B3', ['T4-B1'], 6, 9, 'tiada', 0.77, 'kertas'],
  ['q06', 'Matematik K1 2022 Pulau Pinang', 'objektif', 'T4-B3', [], null, 5, 'tiada', 0.64, 'carian'],
  ['q07', 'Matematik K1 2023 Kelantan', 'objektif', 'T4-B3', [], null, 6, 'ada_skema', 0.86],
  ['q08', 'Matematik K2 2023 Sabah', 'subjektif', 'T4-B7', [], 6, 11, 'ada_skema', 0.9],
  ['q09', 'Matematik K2 2022 Pahang', 'subjektif', 'T4-B7', [], 4, 13, 'ada_skema', 0.83],
  ['q10', 'Matematik K1 2021 Sabah', 'objektif', 'T4-B7', [], null, 7, 'ada_skema', 0.84],
  ['q11', 'Matematik K2 2021 Terengganu', 'subjektif', 'T5-B2', [], 5, 8, 'cadangan_sahaja', 0.42],
  ['q12', 'Matematik K1 2021 Negeri Sembilan', 'objektif', 'T5-B2', [], null, 9, 'ada_skema', 0.81],
  ['q13', 'Matematik K2 2022 Melaka', 'subjektif', 'T5-B2', ['T5-B6'], 6, 16, 'ada_skema', 0.93],
  ['q14', 'Matematik K1 2022 Johor', 'objektif', 'T5-B6', [], null, 11, 'ada_skema', 0.89],
  ['q15', 'Matematik K2 2021 Johor', 'subjektif', 'T5-B6', [], 4, 7, 'cadangan_sahaja', 0.74],
  ['q16', 'Matematik K2 2022 Perlis', 'subjektif', 'T5-B6', [], 3, 6, 'ada_skema', 0.8],
  ['q17', 'Matematik K1 2023 Perak', 'objektif', 'T5-B6', [], null, 8, 'ada_skema', 0.84],
  ['q18', 'Matematik K2 2021 Perlis', 'subjektif', 'T5-B8', ['T4-B1'], 6, 20, 'tiada', 0.39, 'carian'],
  ['q19', 'Matematik K2 2023 Sarawak', 'subjektif', 'T5-B8', [], 4, 14, 'tiada', 0.68, 'kertas'],
  ['q20', 'Matematik K2 2023 Selangor', 'subjektif', 'T5-B8', ['T4-B7'], 5, 18, 'ada_skema', 0.74],
]

export const QUESTIONS: Question[] = ROWS.map(
  ([id, kertas, jenis, babUtama, babSampingan, markah, halaman, jawapan, keyakinan, puncaTiada]) => ({
    id,
    kertas,
    jenis,
    babUtama,
    babSampingan,
    markah,
    halaman,
    jawapan,
    keyakinan,
    puncaTiada,
  }),
)

export const CURRENT_PLAN = 'percuma' as const

export const USAGE = {
  setHariIni: { guna: 2, had: 5 },
  pdf: { guna: 1, had: 3 },
}

export const SAVED_SETS = [
  { id: 's1', nama: 'Ulangkaji Kuadratik + Matriks', tarikh: '10 Dis 2026', markah: 100 },
  { id: 's2', nama: 'Objektif Trigonometri', tarikh: '6 Dis 2026', markah: 40 },
]

export function getChapter(kod: string) {
  return CHAPTERS.find((c) => c.kod === kod)
}

export function countQuestionsByChapter(kod: string) {
  return QUESTIONS.filter((q) => q.babUtama === kod).length
}

export function parseFilters(sp: Record<string, string | string[] | undefined>) {
  const babRaw = typeof sp.bab === 'string' ? sp.bab : null
  const jenisRaw = typeof sp.jenis === 'string' ? sp.jenis : 'semua'
  const bab = babRaw && getChapter(babRaw) ? babRaw : null
  const jenis: TypeFilter = jenisRaw === 'objektif' || jenisRaw === 'subjektif' ? jenisRaw : 'semua'
  return { bab, jenis }
}

export function filterQuestions(bab: string | null, jenis: TypeFilter) {
  return QUESTIONS.filter((q) => (bab === null || q.babUtama === bab) && (jenis === 'semua' || q.jenis === jenis))
}

export function filterQuery(bab: string | null, jenis: TypeFilter) {
  const p = new URLSearchParams()
  if (bab) p.set('bab', bab)
  if (jenis !== 'semua') p.set('jenis', jenis)
  const s = p.toString()
  return s ? `?${s}` : ''
}
