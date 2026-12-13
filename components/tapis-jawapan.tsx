type Props = {
  aktif: boolean
  onTukar: (aktif: boolean) => void
}

export function TapisJawapan({ aktif, onTukar }: Props) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border bg-surface px-3 py-2 text-sm has-focus-visible:outline-2 has-focus-visible:outline-primary">
      <input
        type="checkbox"
        checked={aktif}
        onChange={(e) => onTukar(e.target.checked)}
        className="size-5 shrink-0 accent-primary focus-visible:outline-none"
      />
      <span className="min-w-0 flex-1 leading-snug">Hanya soalan yang ada jawapan</span>
    </label>
  )
}
