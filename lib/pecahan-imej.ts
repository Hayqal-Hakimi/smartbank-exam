import data from './pecahan-imej.json'

export type PecahanImej = {
  w: number
  h: number
  /** Sempadan segmen (0..1), termasuk 0 dan 1. */
  cuts: number[]
}

const mentah = data as Record<string, number[]>

export function getPecahanImej(id: string): PecahanImej | null {
  const nilai = mentah[id]
  if (!nilai || nilai.length < 3) return null
  const [w, h, ...dalaman] = nilai
  if (!w || !h) return null
  return { w, h, cuts: [0, ...dalaman, 1] }
}
