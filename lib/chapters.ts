export type TahapKod = 1 | 4 | 5

export type ChapterDef = {
  kod: string
  nama: string
  tahap: TahapKod
  kumpulanLabel: string
}

export const CHAPTERS: ChapterDef[] = [
  {
    kod: 'T1-T3',
    nama: 'Asas Tingkatan 1–3 (Jujukan, Bulatan, Poligon, Pythagoras, Garis Lurus, Indeks, dll.)',
    tahap: 1,
    kumpulanLabel: 'Tingkatan 1–3 (Asas)',
  },
  {
    kod: 'T4-B1',
    nama: 'Fungsi dan Persamaan Kuadratik dalam Satu Pemboleh Ubah',
    tahap: 4,
    kumpulanLabel: 'Tingkatan 4',
  },
  { kod: 'T4-B2', nama: 'Asas Nombor', tahap: 4, kumpulanLabel: 'Tingkatan 4' },
  { kod: 'T4-B3', nama: 'Penaakulan Logik', tahap: 4, kumpulanLabel: 'Tingkatan 4' },
  { kod: 'T4-B4', nama: 'Operasi Set', tahap: 4, kumpulanLabel: 'Tingkatan 4' },
  { kod: 'T4-B5', nama: 'Rangkaian dalam Teori Graf', tahap: 4, kumpulanLabel: 'Tingkatan 4' },
  {
    kod: 'T4-B6',
    nama: 'Ketaksamaan Linear dalam Dua Pemboleh Ubah',
    tahap: 4,
    kumpulanLabel: 'Tingkatan 4',
  },
  { kod: 'T4-B7', nama: 'Graf Gerakan', tahap: 4, kumpulanLabel: 'Tingkatan 4' },
  { kod: 'T4-B8', nama: 'Sukatan Serakan Data Tak Terkumpul', tahap: 4, kumpulanLabel: 'Tingkatan 4' },
  { kod: 'T4-B9', nama: 'Kebarangkalian Peristiwa Bergabung', tahap: 4, kumpulanLabel: 'Tingkatan 4' },
  {
    kod: 'T4-B10',
    nama: 'Matematik Pengguna: Pengurusan Kewangan',
    tahap: 4,
    kumpulanLabel: 'Tingkatan 4',
  },
  { kod: 'T5-B1', nama: 'Ubahan', tahap: 5, kumpulanLabel: 'Tingkatan 5' },
  { kod: 'T5-B2', nama: 'Matriks', tahap: 5, kumpulanLabel: 'Tingkatan 5' },
  { kod: 'T5-B3', nama: 'Matematik Pengguna: Insurans', tahap: 5, kumpulanLabel: 'Tingkatan 5' },
  { kod: 'T5-B4', nama: 'Matematik Pengguna: Percukaian', tahap: 5, kumpulanLabel: 'Tingkatan 5' },
  {
    kod: 'T5-B5',
    nama: 'Kekongruenan, Pembesaran dan Gabungan Transformasi',
    tahap: 5,
    kumpulanLabel: 'Tingkatan 5',
  },
  {
    kod: 'T5-B6',
    nama: 'Nisbah dan Graf Fungsi Trigonometri',
    tahap: 5,
    kumpulanLabel: 'Tingkatan 5',
  },
  { kod: 'T5-B7', nama: 'Sukatan Serakan Data Terkumpul', tahap: 5, kumpulanLabel: 'Tingkatan 5' },
  { kod: 'T5-B8', nama: 'Pemodelan Matematik', tahap: 5, kumpulanLabel: 'Tingkatan 5' },
]

export const CHAPTER_GROUPS: { tahap: TahapKod; label: string }[] = [
  { tahap: 4, label: 'Tingkatan 4' },
  { tahap: 5, label: 'Tingkatan 5' },
  { tahap: 1, label: 'Tingkatan 1–3 (Asas)' },
]

const CHAPTER_MAP = new Map(CHAPTERS.map((c) => [c.kod, c]))

export function getChapter(kod: string): ChapterDef | undefined {
  return CHAPTER_MAP.get(kod)
}

export function isValidChapterCode(kod: string): boolean {
  return CHAPTER_MAP.has(kod)
}
