/** Tahap zum awal paparan penuh: isi lebar ruang, tetapi tidak melebihi saiz asal imej. */
export function zumAwalLebarPenuh(lebarImej: number, lebarRuang: number): number {
  if (!(lebarImej > 0) || !(lebarRuang > 0)) return 1
  return Math.min(1, lebarRuang / lebarImej)
}
