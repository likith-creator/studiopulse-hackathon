import { useRef, useState } from 'react'
import { motion } from 'framer-motion'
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
  const cardRef = useRef(null)
  const [spot, setSpot] = useState({ x: 0, y: 0, opacity: 0 })

  const interactive = typeof onClick === 'function'
  const deltaClass =
    deltaTone === 'negative' ? 'text-rose-400' : 'text-emerald-400'

  const handleMouseMove = (e) => {
    if (!cardRef.current) return
    const rect = cardRef.current.getBoundingClientRect()
    setSpot({
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
      opacity: 1,
    })
  }

  return (
    <motion.div
      ref={cardRef}
      whileHover={{ y: -4, scale: 1.01 }}
      transition={{ type: 'spring', stiffness: 320, damping: 24 }}
      onMouseMove={handleMouseMove}
      onMouseLeave={() => setSpot((s) => ({ ...s, opacity: 0 }))}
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
      className={`group relative flex h-full flex-col justify-between overflow-hidden rounded-3xl border p-6 backdrop-blur-xl transition-colors ${
        highlight
          ? 'border-rose-500/40 bg-rose-950/25 shadow-[0_16px_40px_-15px_rgba(244,63,94,0.3)]'
          : 'border-white/10 bg-slate-900/65 shadow-[0_16px_40px_-15px_rgba(0,0,0,0.5)] hover:border-indigo-400/35'
      } ${interactive ? 'cursor-pointer' : ''}`}
    >
      {/* Aceternity Cursor Spotlight Sheen */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-px rounded-3xl transition-opacity duration-300"
        style={{
          opacity: spot.opacity,
          background: `radial-gradient(280px circle at ${spot.x}px ${spot.y}px, rgba(99, 102, 241, 0.16), transparent 75%)`,
        }}
      />

      <div className="relative z-10 flex items-start justify-between gap-3">
        <span className="text-[11px] font-semibold uppercase tracking-widest text-slate-400">
          {eyebrow}
        </span>
        <div className="flex items-center gap-2">
          {badge && <StatusBadge variant={badge.variant} label={badge.label} />}
          {Icon && (
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl border border-white/10 bg-white/5 text-indigo-300">
              <Icon className="h-4 w-4" aria-hidden="true" />
            </div>
          )}
        </div>
      </div>

      <div className="relative z-10 mt-5">
        <div className="text-3xl font-bold tracking-tight tabular-nums text-white">
          {value}
        </div>
        {subtext && <p className="mt-1.5 text-xs leading-relaxed text-slate-400">{subtext}</p>}
      </div>

      {delta && (
        <div className={`relative z-10 mt-4 border-t border-white/10 pt-3 text-xs font-semibold ${deltaClass}`}>
          {delta}
        </div>
      )}
    </motion.div>
  )
}