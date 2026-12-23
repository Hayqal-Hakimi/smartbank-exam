import { isValidChapterCode } from '@/lib/chapters'

export type SetType = 'subjektif' | 'campur' | 'objektif'
export type JenisJawapan = 'ada_skema' | 'cadangan_sahaja' | 'tiada'
export type PuncaTiada = 'kertas' | 'carian'

export const SET_TYPES: { value: SetType; nama: string; butiran: string }[] = [
  { value: 'subjektif', nama: 'Subjektif', butiran: '100 markah' },
  { value: 'campur', nama: 'Campur', butiran: '30 objektif + subjektif (70 markah)' },
  { value: 'objektif', nama: 'Objektif', butiran: '40 soalan' },
]

export function isSetType(value: string | null | undefined): value is SetType {
  return value === 'subjektif' || value === 'campur' || value === 'objektif'
}

export function getSetType(value: SetType) {
  return SET_TYPES.find((s) => s.value === value)
}

export function parseHanyaJawapan(raw: string | null | undefined): boolean {
  return raw === '1'
}

export function parseBabParam(raw: string | null | undefined): string[] {
  if (!raw) return []
  const seen = new Set<string>()
  for (const part of raw.split(',')) {
    const k = part.trim()
    if (k && isValidChapterCode(k)) {
      seen.add(k)
    }
  }
  return Array.from(seen)
}
