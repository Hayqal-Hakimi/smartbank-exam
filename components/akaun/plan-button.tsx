'use client'

import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { DemoNote } from '@/components/shared'

export function PlanButton({ nama }: { nama: string }) {
  const [toast, setToast] = useState(false)

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(false), 2000)
    return () => clearTimeout(t)
  }, [toast])

  return (
    <div className="flex flex-col gap-1">
      <Button
        variant="outline"
        aria-disabled="true"
        onClick={() => setToast(true)}
        className="w-full opacity-50 aria-disabled:pointer-events-auto"
      >
        {`Pilih ${nama}`}
      </Button>
      <DemoNote />
      <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-24 z-30 flex justify-center px-4">
        {toast && (
          <span className="rounded-md border bg-text px-4 py-2 text-sm font-semibold text-surface">demo sahaja</span>
        )}
      </div>
    </div>
  )
}
