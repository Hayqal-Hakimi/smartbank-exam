export type SetType = 'subjektif' | 'campur' | 'objektif'
export type JenisJawapan = 'ada_skema' | 'cadangan_sahaja' | 'tiada'
export type PuncaTiada = 'kertas' | 'carian'

export const SET_TYPES: { value: SetType; nama: string; butiran: string }[] = [
  { value: 'campur', nama: 'Campur', butiran: '30 objektif + subjektif (70 markah)' },
  { value: 'objektif', nama: 'Objektif', butiran: '40 soalan' },
  { value: 'subjektif', nama: 'Subjektif', butiran: '100 markah' },
]

export function getSetType(value: SetType) {
  return SET_TYPES.find((s) => s.value === value)
}
