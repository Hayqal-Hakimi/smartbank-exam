import type { Metadata } from 'next'
import Link from 'next/link'
import { auth } from '@/auth'
import { prisma } from '@/lib/prisma'
import { PageTitle } from '@/components/shared'
import { AdminPaymentsClient } from '@/components/admin/admin-payments-client'

export const metadata: Metadata = { title: 'Panel Admin — SmartBank Study' }

export default async function AdminPage() {
  const session = await auth()

  if (!session?.user?.id || session.user.role !== 'ADMIN') {
    return (
      <div className="flex flex-col gap-3">
        <PageTitle title="Akses Terhad" description="Halaman ini hanya untuk pentadbir." />
        <Link href="/akaun" className="text-sm font-semibold text-primary underline">
          Kembali ke Akaun
        </Link>
      </div>
    )
  }

  const submissions = await prisma.paymentSubmission.findMany({
    orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
    take: 50,
    include: {
      user: { select: { id: true, name: true, email: true, plan: true } },
    },
  })

  return (
    <div className="flex flex-1 flex-col gap-4 md:mx-auto md:w-full md:max-w-3xl">
      <PageTitle
        title="Semakan Bayaran Manual"
        description="Sahkan ID transaksi DuitNow / TNG pelajar untuk mengaktifkan pelan RM5 atau RM10."
      />
      <AdminPaymentsClient
        initialItems={submissions.map((s) => ({
          id: s.id,
          plan: s.plan,
          amountSen: s.amountSen,
          transactionRef: s.transactionRef,
          nota: s.nota,
          status: s.status,
          createdAt: s.createdAt.toISOString(),
          user: s.user,
        }))}
      />
    </div>
  )
}
