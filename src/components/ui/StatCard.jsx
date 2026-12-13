import StatusBadge from './StatusBadge.jsx'

export default function StatCard({
  eyebrow,
  value,
  subtext,
  delta,
  deltaTone = 'positive',
  badge,
  icon: Icon,
  highlight = false,
  onClick,
}) {
  const interactive = typeof onClick === 'function'
  const deltaClass =
    deltaTone === 'negative' ? 'text-rose-600' : 'text-emerald-600'

  return (
    <div
      role={interactive ? 'button' : undefined}
      tabIndex={interactive ? 0 : undefined}
      onClick={onClick}
      onKeyDown={
        interactive
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                onClick()
              }
            }
          : undefined
      }
      className={`flex h-full flex-col justify-between rounded-2xl border p-5 shadow-sm transition-all ${
        highlight
          ? 'border-rose-300 bg-rose-50/40 ring-1 ring-rose-200'
          : 'border-slate-200/80 bg-white'
      } ${interactive ? 'cursor-pointer hover:border-emerald-300 hover:shadow-md' : ''}`}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
          {eyebrow}
        </span>
        <div className="flex items-center gap-2">
          {badge && <StatusBadge variant={badge.variant} label={badge.label} />}
          {Icon && (
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
              <Icon className="h-4 w-4" aria-hidden="true" />
            </div>
          )}
        </div>
      </div>

      <div className="mt-4">
        <div className="text-2xl font-bold tracking-tight tabular-nums text-slate-900">
          {value}
        </div>
        {subtext && <p className="mt-1 text-xs text-slate-500">{subtext}</p>}
      </div>

      {delta && (
        <div className={`mt-3 border-t border-slate-100 pt-2.5 text-xs font-semibold ${deltaClass}`}>
          {delta}
        </div>
      )}
    </div>
  )
}