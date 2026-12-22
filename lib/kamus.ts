import { getChapter } from '@/lib/chapters'

type KamusEntry = {
  kod: string
  terms: string[]
}

const KAMUS_DATA: KamusEntry[] = [
  {
    kod: 'T1-T3',
    terms: [
      'jujukan', 'pola nombor', 'sebutan', 'bentuk piawai', 'angka bererti', 'standard form',
      'significant figure', 'hukum indeks', 'indeks', 'indices', 'faktorkan', 'factorise',
      'ungkapan algebra', 'persamaan linear serentak', 'tangen kepada bulatan', 'tangen sepunya',
      'sisi empat kitaran', 'cyclic quadrilateral', 'sukuan bulatan', 'panjang lengkok',
      'luas sektor', 'perentas', 'lilitan', 'poligon sekata', 'pentagon sekata', 'heksagon sekata',
      'sudut peluaran', 'sudut pedalaman', 'pelan dan dongakan', 'plan and elevation',
      'unjuran ortogon', 'lokus', 'locus', 'lukisan berskala', 'scale drawing', 'pythagoras',
      'kecerunan', 'gradient', 'garis lurus', 'titik tengah', 'midpoint', 'luas permukaan',
      'isipadu', 'isi padu', 'silinder', 'piramid', 'prisma', 'hemisfera', 'sfera', 'kon',
    ],
  },
  {
    kod: 'T4-B1',
    terms: [
      'kuadratik', 'quadratic', 'fungsi kuadratik', 'persamaan kuadratik', 'punca-punca',
      'lengkapkan kuasa dua', 'menyempurnakan kuasa dua', 'completing the square',
      'parabola', 'paksi simetri', 'titik maksimum', 'titik minimum', 'pembezalayan',
      'discriminant', 'bentuk verteks', 'bentuk am',
    ],
  },
  {
    kod: 'T4-B2',
    terms: [
      'asas nombor', 'number base', 'asas dua', 'asas 2', 'asas lima', 'asas 5', 'asas lapan',
      'asas 8', 'asas sembilan', 'asas 9', 'perduaan', 'binary', 'oktal', 'octal',
      'perenambelasan', 'hexadecimal', 'nilai tempat', 'nilai digit', 'tukar kepada asas',
    ],
  },
  {
    kod: 'T4-B3',
    terms: [
      'penaakulan logik', 'logical reasoning', 'pernyataan majmuk', 'pernyataan', 'akas',
      'converse', 'songsang', 'inverse', 'kontrapositif', 'contrapositive', 'hujah', 'argument',
      'deduktif', 'induktif', 'premis', 'pengkuantiti', 'implikasi', 'jika p maka q',
      'jika dan hanya jika', 'nilai kebenaran', 'penafian', 'antijadian', 'sah dan munasabah',
    ],
  },
  {
    kod: 'T4-B4',
    terms: [
      'operasi set', 'set operations', 'set semesta', 'universal set', 'persilangan',
      'intersection', 'kesatuan', 'union', 'subset', 'gambar rajah venn', 'rajah venn', 'venn',
      'pelengkap', 'set kosong', 'unsur', 'bilangan unsur',
    ],
  },
  {
    kod: 'T4-B5',
    terms: [
      'teori graf', 'graph theory', 'rangkaian', 'network', 'bucu', 'verteks', 'vertices',
      'pemberat', 'weighted', 'laluan terpendek', 'shortest path', 'pokok', 'darjah', 'tepi',
      'edge', 'matriks jarak', 'graf terarah', 'graf tak terarah', 'litar', 'gelung', 'subgraf',
    ],
  },
  {
    kod: 'T4-B6',
    terms: [
      'ketaksamaan linear', 'linear inequality', 'rantau sepunya', 'rantau berlorek',
      'lorek rantau', 'ketaksamaan serentak', 'ketaksamaan', 'inequality', 'selebih-lebihnya',
    ],
  },
  {
    kod: 'T4-B7',
    terms: [
      'graf gerakan', 'motion graph', 'graf jarak-masa', 'distance-time', 'graf laju-masa',
      'speed-time', 'laju seragam', 'laju purata', 'pecutan', 'acceleration', 'nyahpecutan',
      'deceleration', 'sesaran', 'halaju', 'jarak dilalui', 'kadar perubahan laju',
    ],
  },
  {
    kod: 'T4-B8',
    terms: [
      'data tak terkumpul', 'ungrouped data', 'serakan', 'julat', 'sisihan piawai',
      'standard deviation', 'varians', 'variance', 'kuartil', 'plot titik', 'dot plot',
      'batang dan daun', 'stem-and-leaf', 'pencilan', 'outlier', 'lebih konsisten', 'cerapan',
    ],
  },
  {
    kod: 'T4-B9',
    terms: [
      'kebarangkalian', 'probability', 'peristiwa bergabung', 'combined events',
      'saling eksklusif', 'mutually exclusive', 'peristiwa bersandar', 'peristiwa tak bersandar',
      'ruang sampel', 'sample space', 'rajah pokok', 'tree diagram', 'secara rawak',
    ],
  },
  {
    kod: 'T4-B10',
    terms: [
      'pengurusan kewangan', 'financial plan', 'pelan kewangan', 'aliran tunai', 'cash flow',
      'faedah kompaun', 'compound interest', 'faedah mudah', 'simple interest', 'nilai matang',
      'aset', 'liabiliti', 'insolvensi', 'nilai bersih', 'net worth', 'kad kredit', 'unit amanah',
      'amanah saham', 'dividen', 'simpanan tetap', 'pulangan pelaburan', 'pemurataan kos ringgit',
    ],
  },
  {
    kod: 'T5-B1',
    terms: [
      'ubahan', 'variation', 'ubahan langsung', 'direct variation', 'ubahan songsang',
      'inverse variation', 'ubahan gabungan', 'combined variation', 'ubahan tercantum',
      'berubah secara langsung', 'berubah secara songsang', 'berkadar terus', 'pemalar ubahan',
    ],
  },
  {
    kod: 'T5-B2',
    terms: [
      'matriks', 'matrix', 'matrices', 'determinan', 'penentu', 'determinant', 'matriks songsang',
      'inverse matrix', 'matriks identiti', 'identity matrix', 'kaedah matriks', 'pendaraban matriks',
      'peringkat matriks', 'unsur matriks',
    ],
  },
  {
    kod: 'T5-B3',
    terms: [
      'insurans', 'insurance', 'takaful', 'polisi insurans', 'premium', 'deduktibel',
      'deductible', 'ko-insurans', 'co-insurance', 'coinsurance', 'nilai muka', 'face value',
      'indemniti', 'insurans hayat', 'insurans motor', 'insurans perubatan', 'insurans kebakaran',
      'nilai boleh insurans', 'diskaun tanpa tuntutan',
    ],
  },
  {
    kod: 'T5-B4',
    terms: [
      'percukaian', 'cukai', 'tax', 'pendapatan bercukai', 'chargeable income', 'pelepasan cukai',
      'tax relief', 'rebat cukai', 'pcb', 'potongan cukai bulanan', 'cukai jalan', 'road tax',
      'zakat', 'cukai pendapatan', 'income tax', 'kadar cukai', 'taksiran bersama',
      'taksiran berasingan', 'cukai pintu', 'cukai tanah', 'cukai perkhidmatan',
    ],
  },
  {
    kod: 'T5-B5',
    terms: [
      'kekongruenan', 'kongruen', 'congruent', 'pembesaran', 'enlargement', 'transformasi',
      'gabungan transformasi', 'putaran', 'rotation', 'pantulan', 'reflection', 'translasi',
      'translation', 'faktor skala', 'scale factor', 'pusat pembesaran', 'teselasi', 'isometri',
    ],
  },
  {
    kod: 'T5-B6',
    terms: [
      'trigonometri', 'trigonometric', 'nisbah trigonometri', 'graf fungsi trigonometri',
      'sinus', 'sine', 'kosinus', 'cosine', 'tangen', 'tangent', 'hipotenus', 'hypotenuse',
      'sisi bertentangan', 'sisi bersebelahan', 'sudut dongak', 'sudut tunduk', 'sukuan',
      'sudut rujukan sepadan', 'radian',
    ],
  },
  {
    kod: 'T5-B7',
    terms: [
      'data terkumpul', 'grouped data', 'selang kelas', 'class interval', 'kelas mod',
      'modal class', 'kekerapan longgokan', 'cumulative frequency', 'sempadan atas',
      'sempadan bawah', 'titik tengah kelas', 'histogram', 'ogif', 'ogive', 'plot kotak',
      'box plot', 'poligon kekerapan', 'julat antara kuartil', 'jadual kekerapan',
    ],
  },
  {
    kod: 'T5-B8',
    terms: [
      'pemodelan matematik', 'permodelan matematik', 'mathematical modelling', 'model matematik',
      'model regresi', 'regresi', 'regression', 'penyuaian terbaik', 'line of best fit',
      'model linear', 'model kuadratik', 'model eksponen', 'masalah dunia sebenar',
      'membuat andaian',
    ],
  },
]

export type KamusMatch = {
  kod: string
  nama: string
  matchedTerms: string[]
}

export function normalizeSearchTerm(raw: string): string {
  return raw.trim().toLowerCase().replace(/\s+/g, ' ')
}

export function searchChapterKeywords(rawQuery: string): {
  query: string
  matches: KamusMatch[]
  isUnknown: boolean
} {
  const query = normalizeSearchTerm(rawQuery)
  if (!query || query.length < 2) {
    return { query, matches: [], isUnknown: false }
  }

  const matches: KamusMatch[] = []
  for (const entry of KAMUS_DATA) {
    const matchedTerms = entry.terms.filter(
      (term) => term.includes(query) || query.includes(term),
    )
    if (matchedTerms.length > 0) {
      const chapter = getChapter(entry.kod)
      matches.push({
        kod: entry.kod,
        nama: chapter?.nama ?? entry.kod,
        matchedTerms: matchedTerms.slice(0, 3),
      })
    }
  }

  return {
    query,
    matches,
    isUnknown: query.length >= 3 && matches.length === 0,
  }
}
