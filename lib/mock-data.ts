export type Tingkatan = 4 | 5
export type JenisSoalan = 'objektif' | 'subjektif'
export type JenisJawapan = 'ada_skema' | 'cadangan_sahaja' | 'tiada'
export type PuncaTiada = 'kertas' | 'carian'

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
  /** Hanya untuk dalaman — tidak dipaparkan kepada pelajar. */
  keyakinan: number
  /** Diisi hanya apabila jawapan = 'tiada'. */
  puncaTiada?: PuncaTiada
  ringkasan: string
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

export const QUESTIONS: Question[] = [
  {
    id: 'q01',
    kertas: 'Matematik K1 2021 Melaka',
    jenis: 'objektif',
    babUtama: 'T4-B1',
    babSampingan: [],
    markah: null,
    halaman: 3,
    jawapan: 'ada_skema',
    keyakinan: 0.92,
    ringkasan: 'Cari punca-punca bagi persamaan kuadratik 2x² − 5x − 3 = 0.',
  },
  {
    id: 'q02',
    kertas: 'Matematik K2 2022 Selangor',
    jenis: 'subjektif',
    babUtama: 'T4-B1',
    babSampingan: ['T5-B6'],
    markah: 5,
    halaman: 4,
    jawapan: 'ada_skema',
    keyakinan: 0.88,
    ringkasan: 'Lakar graf fungsi kuadratik f(x) = x² − 4x + 3 dan nyatakan titik minimum.',
  },
  {
    id: 'q03',
    kertas: 'Matematik K2 2021 Johor',
    jenis: 'subjektif',
    babUtama: 'T5-B1',
    babSampingan: [],
    markah: 4,
    halaman: 7,
    jawapan: 'cadangan_sahaja',
    keyakinan: 0.81,
    ringkasan: 'y berubah secara langsung dengan x² dan secara songsang dengan z. Cari nilai y.',
  },
  {
    id: 'q04',
    kertas: 'Matematik K1 2023 Perak',
    jenis: 'objektif',
    babUtama: 'T4-B2',
    babSampingan: [],
    markah: null,
    halaman: 2,
    jawapan: 'ada_skema',
    keyakinan: 0.95,
    ringkasan: 'Ungkapkan 214₅ sebagai nombor dalam asas sepuluh.',
  },
  {
    id: 'q05',
    kertas: 'Matematik K2 2022 Kedah',
    jenis: 'subjektif',
    babUtama: 'T4-B4',
    babSampingan: ['T4-B3'],
    markah: 6,
    halaman: 9,
    jawapan: 'tiada',
    puncaTiada: 'kertas',
    keyakinan: 0.77,
    ringkasan: 'Lorek rantau P ∩ (Q ∪ R)′ pada gambar rajah Venn yang diberi.',
  },
  {
    id: 'q06',
    kertas: 'Matematik K1 2022 Pulau Pinang',
    jenis: 'objektif',
    babUtama: 'T4-B3',
    babSampingan: [],
    markah: null,
    halaman: 5,
    jawapan: 'tiada',
    puncaTiada: 'carian',
    keyakinan: 0.64,
    ringkasan: 'Tulis akas bagi implikasi "Jika x > 3, maka x² > 9".',
  },
  {
    id: 'q07',
    kertas: 'Matematik K2 2023 Sabah',
    jenis: 'subjektif',
    babUtama: 'T4-B7',
    babSampingan: [],
    markah: 6,
    halaman: 11,
    jawapan: 'ada_skema',
    keyakinan: 0.9,
    ringkasan: 'Berdasarkan graf laju-masa, hitung jarak yang dilalui dalam 20 saat pertama.',
  },
  {
    id: 'q08',
    kertas: 'Matematik K2 2021 Terengganu',
    jenis: 'subjektif',
    babUtama: 'T5-B2',
    babSampingan: [],
    markah: 5,
    halaman: 8,
    jawapan: 'cadangan_sahaja',
    keyakinan: 0.42,
    ringkasan: 'Cari matriks songsang, kemudian selesaikan persamaan linear serentak.',
  },
  {
    id: 'q09',
    kertas: 'Matematik K1 2023 Kelantan',
    jenis: 'objektif',
    babUtama: 'T4-B9',
    babSampingan: [],
    markah: null,
    halaman: 6,
    jawapan: 'ada_skema',
    keyakinan: 0.86,
    ringkasan: 'Kebarangkalian memilih dua guli merah berturut-turut tanpa pengembalian.',
  },
  {
    id: 'q10',
    kertas: 'Matematik K2 2022 Pahang',
    jenis: 'subjektif',
    babUtama: 'T4-B10',
    babSampingan: [],
    markah: 4,
    halaman: 13,
    jawapan: 'tiada',
    puncaTiada: 'kertas',
    keyakinan: 0.71,
    ringkasan: 'Hitung aliran tunai bulanan Encik Rahim dan nyatakan sama ada positif atau negatif.',
  },
  {
    id: 'q11',
    kertas: 'Matematik K2 2023 Sarawak',
    jenis: 'subjektif',
    babUtama: 'T5-B3',
    babSampingan: ['T4-B10'],
    markah: 4,
    halaman: 14,
    jawapan: 'cadangan_sahaja',
    keyakinan: 0.68,
    ringkasan: 'Hitung bayaran pampasan selepas deduktibel RM500 dan ko-insurans 80/20.',
  },
  {
    id: 'q12',
    kertas: 'Matematik K1 2021 Negeri Sembilan',
    jenis: 'objektif',
    babUtama: 'T5-B4',
    babSampingan: [],
    markah: null,
    halaman: 9,
    jawapan: 'tiada',
    puncaTiada: 'carian',
    keyakinan: 0.58,
    ringkasan: 'Tentukan pendapatan bercukai selepas pelepasan dan pengecualian cukai.',
  },
  {
    id: 'q13',
    kertas: 'Matematik K2 2022 Melaka',
    jenis: 'subjektif',
    babUtama: 'T5-B5',
    babSampingan: [],
    markah: 6,
    halaman: 16,
    jawapan: 'ada_skema',
    keyakinan: 0.93,
    ringkasan: 'Huraikan pembesaran lengkap dan hitung luas imej jika faktor skala ialah 3.',
  },
  {
    id: 'q14',
    kertas: 'Matematik K1 2022 Johor',
    jenis: 'objektif',
    babUtama: 'T5-B6',
    babSampingan: [],
    markah: null,
    halaman: 11,
    jawapan: 'ada_skema',
    keyakinan: 0.89,
    ringkasan: 'Nyatakan nilai kos 240° tanpa menggunakan kalkulator.',
  },
  {
    id: 'q15',
    kertas: 'Matematik K2 2023 Selangor',
    jenis: 'subjektif',
    babUtama: 'T5-B7',
    babSampingan: ['T4-B8'],
    markah: 5,
    halaman: 18,
    jawapan: 'cadangan_sahaja',
    keyakinan: 0.74,
    ringkasan: 'Bina ogif daripada jadual kekerapan longgokan dan anggarkan median.',
  },
  {
    id: 'q16',
    kertas: 'Matematik K2 2021 Perlis',
    jenis: 'subjektif',
    babUtama: 'T5-B8',
    babSampingan: ['T4-B1'],
    markah: 6,
    halaman: 20,
    jawapan: 'tiada',
    puncaTiada: 'carian',
    keyakinan: 0.39,
    ringkasan: 'Modelkan kos sewaan basikal sebagai fungsi linear dan ramalkan kos untuk 6 jam.',
  },
  {
    id: 'q17',
    kertas: 'Matematik K1 2023 Perak',
    jenis: 'objektif',
    babUtama: 'T4-B6',
    babSampingan: [],
    markah: null,
    halaman: 8,
    jawapan: 'ada_skema',
    keyakinan: 0.84,
    ringkasan: 'Kenal pasti rantau yang memuaskan y ≤ 2x + 1 dan y > −x.',
  },
  {
    id: 'q18',
    kertas: 'Matematik K2 2022 Kedah',
    jenis: 'subjektif',
    babUtama: 'T4-B5',
    babSampingan: [],
    markah: 3,
    halaman: 6,
    jawapan: 'ada_skema',
    keyakinan: 0.8,
    ringkasan: 'Pada graf berpemberat, cari laluan terpendek dari bandar A ke bandar F.',
  },
  {
    id: 'q19',
    kertas: 'Matematik K1 2021 Sabah',
    jenis: 'objektif',
    babUtama: 'T4-B8',
    babSampingan: [],
    markah: null,
    halaman: 7,
    jawapan: 'cadangan_sahaja',
    keyakinan: 0.55,
    ringkasan: 'Hitung julat antara kuartil bagi set data 12, 15, 18, 20, 22, 25, 30.',
  },
  {
    id: 'q20',
    kertas: 'Matematik K2 2023 WP Kuala Lumpur',
    jenis: 'subjektif',
    babUtama: 'T4-B1',
    babSampingan: ['T5-B8'],
    markah: 4,
    halaman: 5,
    jawapan: 'cadangan_sahaja',
    keyakinan: 0.45,
    ringkasan: 'Luas kebun segi empat tepat ialah 60 m². Bentuk persamaan kuadratik dan cari panjangnya.',
  },
]

export const CURRENT_PLAN = 'percuma' as const

export const USAGE = {
  setHariIni: { guna: 2, had: 5 },
  pdf: { guna: 1, had: 3 },
}

export function getChapter(kod: string) {
  return CHAPTERS.find((c) => c.kod === kod)
}

export function countQuestionsByChapter(kod: string) {
  return QUESTIONS.filter((q) => q.babUtama === kod).length
}
