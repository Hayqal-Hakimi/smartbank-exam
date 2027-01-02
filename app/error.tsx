'use client'

export default function Error({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center gap-4 px-4 text-center">
      <h1 className="text-lg font-semibold">Maaf, berlaku ralat.</h1>
      <p className="text-sm text-muted">
        Halaman ini gagal dimuatkan. Sila cuba lagi sebentar.
      </p>
      <button
        type="button"
        onClick={() => reset()}
        className="min-h-11 rounded-md border px-4 text-sm font-semibold text-primary hover:bg-accent"
      >
        Cuba lagi
      </button>
    </main>
  )
}
