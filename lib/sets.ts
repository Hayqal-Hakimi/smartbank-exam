import { QUESTIONS, getChapter, type Question } from '@/lib/mock-data'

export type SetType = 'subjektif' | 'campur' | 'objektif'

export const SET_TYPES: { value: SetType; nama: string; butiran: string }[] = [
  { value: 'subjektif', nama: 'Subjektif', butiran: '100 markah' },
  { value: 'campur', nama: 'Campur', butiran: '100 markah, objektif maks. 20' },
  { value: 'objektif', nama: 'Objektif', butiran: '40 soalan' },
]

export function isSetType(value: string | null | undefined): value is SetType {
  return value === 'subjektif' || value === 'campur' || value === 'objektif'
}

export function getSetType(value: SetType) {
  return SET_TYPES.find((s) => s.value === value)
}

export function buildPool(bab: string[], jenis: SetType, hanyaJawapan = false): Question[] {
  return QUESTIONS.filter(
    (q) => bab.includes(q.babUtama) && (jenis === 'campur' || q.jenis === jenis) && adaJawapan(q, hanyaJawapan),
  )
}

export function adaJawapan(q: Question, hanyaJawapan: boolean): boolean {
  return !hanyaJawapan || q.jawapan !== 'tiada'
}

export function parseHanyaJawapan(raw: string | null | undefined): boolean {
  return raw === '1'
}

export function totalMarkah(pool: Question[]): number {
  return pool.reduce((n, q) => n + (q.markah ?? 1), 0)
}

export function parseBabParam(raw: string | null | undefined): string[] {
  if (!raw) return []
  return raw
    .split(',')
    .map((k) => k.trim())
    .filter((k) => getChapter(k) !== undefined)
}
