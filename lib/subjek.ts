export type SubjekId =
  | 'matematik'
  | 'bahasa-melayu'
  | 'bahasa-inggeris'
  | 'sejarah'
  | 'pendidikan-islam'
  | 'sains'

export type Subjek = {
  id: SubjekId
  kod: string
  nama: string
  kertas: string
  tersedia: boolean
  href?: string
}

export const SUBJEK: Subjek[] = [
  { id: 'matematik', kod: 'MAT', nama: 'Matematik', kertas: '1449/1', tersedia: true, href: '/matematik' },
  { id: 'bahasa-melayu', kod: 'BM', nama: 'Bahasa Melayu', kertas: '1103/1', tersedia: false },
  { id: 'bahasa-inggeris', kod: 'BI', nama: 'Bahasa Inggeris', kertas: '1119/1', tersedia: false },
  { id: 'sejarah', kod: 'SEJ', nama: 'Sejarah', kertas: '1249/1', tersedia: false },
  { id: 'pendidikan-islam', kod: 'PI', nama: 'Pendidikan Islam', kertas: '1223/1', tersedia: false },
  { id: 'sains', kod: 'SAINS', nama: 'Sains', kertas: '1511/1', tersedia: false },
]

const SUBJEK_BY_ID = Object.fromEntries(SUBJEK.map((s) => [s.id, s])) as Record<SubjekId, Subjek>

export const KUKI_PENGENALAN = 'smartbank_pengenalan'
export const NILAI_KUKI_PENGENALAN = '2'

export function sudahLihatPengenalan(nilai: string | undefined): boolean {
  return nilai === NILAI_KUKI_PENGENALAN
}

// Susunan bila subjek lain aktif: Matematik di hujung supaya ia jatuh di bawah Sains.
const SUSUNAN_SENARAI: SubjekId[] = [
  'bahasa-melayu',
  'bahasa-inggeris',
  'sejarah',
  'pendidikan-islam',
  'sains',
  'matematik',
]

export function normalisasiSubjek(id: string | undefined): SubjekId {
  return id && id in SUBJEK_BY_ID ? (id as SubjekId) : 'matematik'
}

export function subjekById(id: SubjekId): Subjek {
  return SUBJEK_BY_ID[id]
}

export function susunanSenarai(aktif: SubjekId): Subjek[] {
  return SUSUNAN_SENARAI.filter((id) => id !== aktif).map((id) => SUBJEK_BY_ID[id])
}
