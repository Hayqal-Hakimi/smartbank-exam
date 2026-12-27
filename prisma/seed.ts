import { PrismaClient, Prisma, AnswerStatus, QuestionKind } from '@prisma/client'

const prisma = new PrismaClient()

type RawUnitRow = {
  unit_id: string
  kertas: string
  jenis: string
  bab_utama: string
  bab_sampingan: string[]
  markah: number | null
  status: string
  jawapan: string | null
  imej: string | null
  skema: string | null
  atribusi: string | null
  kongsi: string | number | null
  bercampur: boolean | null
}

const STATE_PATTERNS: Array<{ pattern: RegExp; negeri: string }> = [
  { pattern: /\bjohor(?:\s+bahru)?\b|\bmuar\b/i, negeri: 'Johor' },
  { pattern: /\bkedah\b/i, negeri: 'Kedah' },
  { pattern: /\bkelantan\b/i, negeri: 'Kelantan' },
  { pattern: /\bmelaka\b/i, negeri: 'Melaka' },
  { pattern: /\bnegeri\s+sembilan\b/i, negeri: 'Negeri Sembilan' },
  { pattern: /\bpahang\b/i, negeri: 'Pahang' },
  { pattern: /\bperak\b/i, negeri: 'Perak' },
  { pattern: /\bperlis\b/i, negeri: 'Perlis' },
  { pattern: /\bpulau\s+pinang\b/i, negeri: 'Pulau Pinang' },
  { pattern: /\bputrajaya\b/i, negeri: 'Putrajaya' },
  { pattern: /\bsabah\b/i, negeri: 'Sabah' },
  { pattern: /\bsarawak\b|\bbintulu\b/i, negeri: 'Sarawak' },
  { pattern: /\bselangor\b/i, negeri: 'Selangor' },
  { pattern: /\bterengganu\b/i, negeri: 'Terengganu' },
  { pattern: /\b(?:wp\s*)?kuala\s+lumpur\b|\bkl\b/i, negeri: 'Kuala Lumpur' },
  { pattern: /\bsbp\b/i, negeri: 'SBP' },
  { pattern: /\bmrsm\b/i, negeri: 'MRSM' },
  { pattern: /\byik\b/i, negeri: 'YIK' },
  { pattern: /\bmpsm\b/i, negeri: 'MPSM' },
  { pattern: /\bsabk\b/i, negeri: 'SABK' },
]

function extractTahun(kertas: string): number | null {
  const m = kertas.match(/\b(20\d{2})\b/)
  return m ? Number(m[1]) : null
}

function extractNegeri(kertas: string): string | null {
  for (const item of STATE_PATTERNS) {
    if (item.pattern.test(kertas)) return item.negeri
  }
  return null
}

function extractNomborSoalan(unitId: string): number | null {
  const m = unitId.match(/#(\d+)$/)
  return m ? Number(m[1]) : null
}

function formatPaparanKertas(kertas: string, sumber: string, jenis: QuestionKind): string {
  const cleaned = kertas
    .replace(/^(edu|spmpaper|spmtrial)\//, '')
    .replace(/\.pdf$/i, '')
    .trim()
  if (sumber === 'edu') {
    const idMatch = cleaned.match(/^(\d+)/)
    const kLabel = jenis === 'objektif' ? 'K1' : 'K2'
    return idMatch ? `Kertas Edukaji #${idMatch[1]} (${kLabel})` : cleaned
  }
  return cleaned
}

async function main() {
  if (!process.argv.includes('--i-know-this-disables-active-questions')) {
    console.error(
      'Seed dibatalkan: seed menetapkan semua app.questions aktif=false dan mengaktifkan semula baris daripada public.unit (termasuk pendua/pembetulan lama). Jalankan semula dengan: pnpm db:seed -- --i-know-this-disables-active-questions',
    )
    process.exit(1)
  }

  const rows = await prisma.$queryRawUnsafe<RawUnitRow[]>(`
    SELECT
      unit_id,
      kertas,
      jenis,
      bab_utama,
      bab_sampingan,
      markah,
      status,
      jawapan,
      imej,
      skema,
      atribusi,
      kongsi::text AS kongsi,
      bercampur
    FROM public.unit
    WHERE status IN ('ok', 'ada_skema')
    ORDER BY unit_id
  `)

  console.log(`Membaca ${rows.length} unit siap daripada public.unit...`)

  const mapped = rows
    .filter((r) => Boolean(r.imej))
    .map((r) => {
      const jenis: QuestionKind = r.jenis === 'objektif' ? 'objektif' : 'subjektif'
      const sumber = r.kertas.split('/')[0] || 'lain'
      const jawapanHuruf =
        jenis === 'objektif' && r.jawapan && ['A', 'B', 'C', 'D'].includes(r.jawapan.trim().toUpperCase())
          ? r.jawapan.trim().toUpperCase()
          : null
      const skemaKey = r.skema && r.skema.trim() ? r.skema.trim() : null
      const jawapanStatus: AnswerStatus =
        (jenis === 'objektif' && jawapanHuruf) || (jenis === 'subjektif' && skemaKey)
          ? 'ada_skema'
          : 'tiada'
      const markah = jenis === 'objektif' ? 1 : Math.max(0, r.markah ?? 0)
      return {
        id: r.unit_id,
        kertas: r.kertas,
        paparanKertas: formatPaparanKertas(r.kertas, sumber, jenis),
        sumber,
        tahun: extractTahun(r.kertas),
        negeri: extractNegeri(r.kertas),
        nomborSoalan: extractNomborSoalan(r.unit_id),
        jenis,
        babUtama: r.bab_utama,
        babSampingan: r.bab_sampingan ?? [],
        markah,
        jawapanStatus,
        jawapanHuruf,
        puncaTiada: jawapanStatus === 'tiada' ? ('kertas' as const) : null,
        imejKey: r.imej!.trim(),
        skemaKey,
        atribusi: r.atribusi?.trim() || r.kertas,
        kongsi: r.kongsi !== null ? String(r.kongsi) : null,
        bercampur: Boolean(r.bercampur),
        aktif: true,
      }
    })

  await prisma.$transaction(async (tx) => {
    await tx.question.updateMany({ data: { aktif: false } })
    const batchSize = 500
    for (let i = 0; i < mapped.length; i += batchSize) {
      const chunk = mapped.slice(i, i + batchSize)
      const values = chunk.map(
        (item) => Prisma.sql`(
          ${item.id},
          ${item.kertas},
          ${item.paparanKertas},
          ${item.sumber},
          ${item.tahun},
          ${item.negeri},
          ${item.nomborSoalan},
          ${item.jenis}::app."QuestionKind",
          ${item.babUtama},
          ${item.babSampingan}::text[],
          ${item.markah},
          ${item.jawapanStatus}::app."AnswerStatus",
          ${item.jawapanHuruf},
          ${item.puncaTiada}::app."MissingReason",
          ${item.imejKey},
          ${item.skemaKey},
          ${item.atribusi},
          ${item.kongsi ? Number(item.kongsi) : null}::numeric,
          ${item.bercampur},
          ${item.aktif},
          NOW(),
          NOW()
        )`,
      )
      await tx.$executeRaw`
        INSERT INTO app.questions (
          id, kertas, "paparanKertas", sumber, tahun, negeri, "nomborSoalan",
          jenis, "babUtama", "babSampingan", markah, "jawapanStatus", "jawapanHuruf",
          "puncaTiada", "imejKey", "skemaKey", atribusi, kongsi, bercampur, aktif,
          "createdAt", "updatedAt"
        )
        VALUES ${Prisma.join(values)}
        ON CONFLICT (id) DO UPDATE SET
          kertas = EXCLUDED.kertas,
          "paparanKertas" = EXCLUDED."paparanKertas",
          sumber = EXCLUDED.sumber,
          tahun = EXCLUDED.tahun,
          negeri = EXCLUDED.negeri,
          "nomborSoalan" = EXCLUDED."nomborSoalan",
          jenis = EXCLUDED.jenis,
          "babUtama" = EXCLUDED."babUtama",
          "babSampingan" = EXCLUDED."babSampingan",
          markah = EXCLUDED.markah,
          "jawapanStatus" = EXCLUDED."jawapanStatus",
          "jawapanHuruf" = EXCLUDED."jawapanHuruf",
          "puncaTiada" = EXCLUDED."puncaTiada",
          "imejKey" = EXCLUDED."imejKey",
          "skemaKey" = EXCLUDED."skemaKey",
          atribusi = EXCLUDED.atribusi,
          kongsi = EXCLUDED.kongsi,
          bercampur = EXCLUDED.bercampur,
          aktif = EXCLUDED.aktif,
          "updatedAt" = NOW()
      `
      console.log(`Seed selesai ${Math.min(i + batchSize, mapped.length)}/${mapped.length}`)
    }
  }, { timeout: 30000 })

  const count = await prisma.question.count({ where: { aktif: true } })
  console.log(`Jumlah aktif dalam app.questions: ${count}`)
}

main()
  .catch((err) => {
    console.error(err)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
