const VARIANT_STYLES = {
  healthy: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  watch: 'bg-amber-50 text-amber-800 ring-amber-200',
  critical: 'bg-rose-50 text-rose-700 ring-rose-200',
  neutral: 'bg-slate-100 text-slate-700 ring-slate-200',
}

const DOT_STYLES = {
  healthy: 'bg-emerald-500',
  watch: 'bg-amber-500',
  critical: 'bg-rose-500',
  neutral: 'bg-slate-400',
}

export default function StatusBadge({ variant = 'neutral', label }) {
  const pill = VARIANT_STYLES[variant] || VARIANT_STYLES.neutral
  const dot = DOT_STYLES[variant] || DOT_STYLES.neutral

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${pill}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${dot}`} aria-hidden="true" />
      {label}
    </span>
  )
}