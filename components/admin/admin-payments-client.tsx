'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'

type PaymentItem = {
  id: string
  plan: 'PERCUMA' | 'RM5' | 'RM10'
  amountSen: number
  transactionRef: string
  nota: string | null
  status: 'PENDING' | 'APPROVED' | 'REJECTED'
  createdAt: string
  user: {
    id: string
    name: string | null
    email: string | null
    plan: string
  }
}

export function AdminPaymentsClient({ initialItems }: { initialItems: PaymentItem[] }) {
  const [items, setItems] = useState(initialItems)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  async function decide(id: string, decision: 'APPROVE' | 'REJECT') {
    setBusyId(id)
    setMessage(null)
    try {
      const res = await fetch(`/api/admin/payments/${encodeURIComponent(id)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision }),
      })
      const data = await res.json()
      if (!res.ok) {
        setMessage(data.error || 'Gagal memproses permohonan.')
        return
      }
      setItems((prev) =>
        prev.map((item) =>
          item.id === id
            ? { ...item, status: decision === 'APPROVE' ? 'APPROVED' : 'REJECTED' }
            : item,
        ),
      )
      setMessage(`Permohonan ${decision === 'APPROVE' ? 'diluluskan' : 'ditolak'}.`)
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="flex flex-col gap-3">
      {message && <p className="rounded-md bg-accent px-3 py-2 text-xs font-semibold text-primary">{message}</p>}
      {items.length === 0 ? (
        <p className="rounded-lg border border-dashed bg-surface p-4 text-sm text-muted">
          Tiada rekod bayaran manual lagi.
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {items.map((item) => (
            <li key={item.id} className="flex flex-col gap-2 rounded-lg border bg-surface p-3 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold">{`${item.plan} (RM${(item.amountSen / 100).toFixed(0)})`}</span>
                <span className="text-xs font-semibold text-muted">{item.status}</span>
              </div>
              <p className="text-xs text-muted">{`${item.user.name || ''} (${item.user.email || item.user.id})`}</p>
              <p className="font-mono text-xs">{`Ref: ${item.transactionRef}`}</p>
              {item.nota && <p className="text-xs text-muted">{`Nota: ${item.nota}`}</p>}
              {item.status === 'PENDING' && (
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <Button
                    size="sm"
                    disabled={busyId === item.id}
                    onClick={() => decide(item.id, 'APPROVE')}
                  >
                    Luluskan
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busyId === item.id}
                    onClick={() => decide(item.id, 'REJECT')}
                  >
                    Tolak
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
