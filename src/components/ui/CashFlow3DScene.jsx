import { useRef, useState } from 'react'
import {
  motion,
  useMotionValue,
  useSpring,
  useTransform,
} from 'framer-motion'
import { Box, RotateCw, Sparkles } from 'lucide-react'
import { formatINR } from '../../utils/format.js'

export default function CashFlow3DScene({
  buckets = [],
  shockActive = false,
  recoveryApplied = false,
}) {
  const stageRef = useRef(null)
  const [hoveredIdx, setHoveredIdx] = useState(null)
  const [isometricLock, setIsometricLock] = useState(true)

  const mouseX = useMotionValue(0)
  const mouseY = useMotionValue(0)

  const smoothRotateX = useSpring(
    useTransform(mouseY, [-0.5, 0.5], [26, 12]),
    { stiffness: 180, damping: 24 }
  )
  const smoothRotateZ = useSpring(
    useTransform(mouseX, [-0.5, 0.5], [-24, -8]),
    { stiffness: 180, damping: 24 }
  )

  const handleMouseMove = (e) => {
    if (!stageRef.current || isometricLock) return
    const rect = stageRef.current.getBoundingClientRect()
    const nx = (e.clientX - rect.left) / rect.width - 0.5
    const ny = (e.clientY - rect.top) / rect.height - 0.5
    mouseX.set(nx)
    mouseY.set(ny)
  }

  const handleMouseLeave = () => {
    setHoveredIdx(null)
    mouseX.set(0)
    mouseY.set(0)
  }

  const maxAbs = Math.max(
    120000,
    ...buckets.map((b) => Math.max(Math.abs(b.projectedCash), b.inflow + b.outflow))
  )

  const activeBucket =
    hoveredIdx !== null && buckets[hoveredIdx]
      ? buckets[hoveredIdx]
      : buckets[buckets.length - 1] || null

  return (
    <div className="relative overflow-hidden rounded-3xl border border-white/10 bg-slate-900/65 p-6 sm:p-8 backdrop-blur-xl shadow-[0_24px_80px_-20px_rgba(79,70,229,0.28)]">
      {/* Ambient Aurora Orbs */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute -top-24 left-1/3 h-64 w-64 rounded-full blur-3xl transition-colors duration-700 ${
          shockActive && !recoveryApplied
            ? 'bg-rose-500/20'
            : recoveryApplied
              ? 'bg-emerald-500/20'
              : 'bg-indigo-500/20'
        }`}
      />

      {/* Top Header */}
      <div className="relative z-10 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-indigo-400/25 bg-indigo-500/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-indigo-300">
            <Box className="h-3.5 w-3.5" />
            3D Liquidity Terrain · 90-Day Horizon
          </div>
          <h2 className="mt-2.5 text-lg font-bold tracking-tight text-white sm:text-xl">
            Isometric Runway &amp; Solvency Pillars
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Hover any 15-day pillar to inspect net cash, GST buffer &amp; inflow velocity
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setIsometricLock((prev) => !prev)
              mouseX.set(0)
              mouseY.set(0)
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:border-indigo-400/40 hover:bg-white/10 hover:text-white"
          >
            <RotateCw className="h-3.5 w-3.5 text-indigo-400" />
            {isometricLock ? 'Enable Cursor 3D Tilt' : 'Lock Isometric Angle'}
          </button>
        </div>
      </div>

      {/* Live Telemetry Readout Pill */}
      {activeBucket && (
        <motion.div
          key={activeBucket.label}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ type: 'spring', stiffness: 320, damping: 26 }}
          className="relative z-10 mt-5 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/10 bg-slate-950/75 px-4 py-3 text-xs"
        >
          <div className="flex items-center gap-2.5">
            <span
              className={`h-2.5 w-2.5 rounded-full ${
                activeBucket.projectedCash < 0
                  ? 'bg-rose-500 shadow-[0_0_12px_#f43f5e]'
                  : activeBucket.projectedCash < 25000
                    ? 'bg-amber-400 shadow-[0_0_12px_#fbbf24]'
                    : 'bg-emerald-400 shadow-[0_0_12px_#34d399]'
              }`}
            />
            <span className="font-semibold text-white">{activeBucket.label}</span>
            <span className="text-slate-500">·</span>
            <span className="text-slate-400">{activeBucket.windowText}</span>
          </div>

          <div className="flex flex-wrap items-center gap-5 tabular-nums">
            <div>
              <span className="text-slate-500">Projected Cash: </span>
              <span
                className={`font-bold ${
                  activeBucket.projectedCash < 0
                    ? 'text-rose-400'
                    : activeBucket.projectedCash < 25000
                      ? 'text-amber-300'
                      : 'text-emerald-300'
                }`}
              >
                {formatINR(activeBucket.projectedCash)}
              </span>
            </div>
            <div>
              <span className="text-slate-500">Inflows: </span>
              <span className="font-semibold text-indigo-300">
                +{formatINR(activeBucket.inflow)}
              </span>
            </div>
            <div>
              <span className="text-slate-500">Outflows: </span>
              <span className="font-semibold text-slate-300">
                -{formatINR(activeBucket.outflow)}
              </span>
            </div>
          </div>
        </motion.div>
      )}

      {/* 3D Perspective Stage */}
      <div
        ref={stageRef}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        className="perspective-stage relative mt-6 flex h-[310px] w-full items-center justify-center overflow-hidden rounded-2xl border border-white/5 bg-[#050811]/90"
      >
        <motion.div
          style={{
            rotateX: isometricLock ? 24 : smoothRotateX,
            rotateZ: isometricLock ? -16 : smoothRotateZ,
          }}
          animate={
            isometricLock
              ? { y: [0, -5, 0] }
              : undefined
          }
          transition={
            isometricLock
              ? { duration: 5.5, repeat: Infinity, ease: 'easeInOut' }
              : undefined
          }
          className="preserve-3d relative flex h-56 w-[88%] max-w-xl items-end justify-around rounded-2xl border border-indigo-400/20 bg-gradient-to-br from-indigo-950/50 via-slate-900/80 to-slate-950/90 px-4 pb-8 pt-10 shadow-[0_30px_60px_rgba(0,0,0,0.75)]"
        >
          {/* Floor Grid Lines */}
          <div
            aria-hidden="true"
            className="bg-aceternity-grid pointer-events-none absolute inset-0 rounded-2xl opacity-80"
          />

          {/* Safety Floor Plane Indicator */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-3 bottom-16 border-t border-dashed border-emerald-400/35"
          >
            <span className="ml-1 bg-slate-950/90 px-1.5 text-[9px] font-semibold uppercase tracking-wider text-emerald-400/80">
              ₹25k Safe Floor
            </span>
          </div>

          {/* Extruded 3D Pillars */}
          {buckets.map((bucket, idx) => {
            const isNegative = bucket.projectedCash < 0
            const isLow = bucket.projectedCash >= 0 && bucket.projectedCash < 25000
            const normalized = Math.min(
              1,
              Math.max(0.14, Math.abs(bucket.projectedCash) / maxAbs)
            )
            const targetHeight = Math.round(normalized * 145)
            const isHovered = hoveredIdx === idx

            const frontGradient = isNegative
              ? 'from-rose-500 to-rose-700'
              : isLow
                ? 'from-amber-400 to-amber-600'
                : recoveryApplied
                  ? 'from-emerald-400 via-teal-500 to-indigo-600'
                  : 'from-indigo-400 via-indigo-500 to-violet-700'

            const topCapColor = isNegative
              ? 'bg-rose-300'
              : isLow
                ? 'bg-amber-200'
                : recoveryApplied
                  ? 'bg-emerald-200'
                  : 'bg-indigo-200'

            const sideWallColor = isNegative
              ? 'bg-rose-900/90'
              : isLow
                ? 'bg-amber-900/90'
                : 'bg-indigo-950/95'

            const glowShadow = isNegative
              ? 'shadow-[0_0_25px_rgba(244,63,94,0.45)]'
              : recoveryApplied
                ? 'shadow-[0_0_25px_rgba(16,185,129,0.4)]'
                : 'shadow-[0_0_22px_rgba(99,102,241,0.38)]'

            return (
              <div
                key={bucket.label}
                onMouseEnter={() => setHoveredIdx(idx)}
                className="preserve-3d group relative flex flex-col items-center cursor-pointer"
              >
                {/* Floating Value Tag above Pillar */}
                <motion.div
                  animate={{
                    y: isHovered ? -10 : 0,
                    scale: isHovered ? 1.08 : 1,
                  }}
                  transition={{ type: 'spring', stiffness: 350, damping: 22 }}
                  className={`mb-2 rounded-md px-1.5 py-0.5 text-[10px] font-bold tabular-nums backdrop-blur-md ${
                    isNegative
                      ? 'bg-rose-500/25 text-rose-200 ring-1 ring-rose-400/40'
                      : 'bg-white/10 text-slate-100 ring-1 ring-white/15'
                  }`}
                >
                  {bucket.shortCash}
                </motion.div>

                {/* 3D Extruded Prism */}
                <motion.div
                  initial={{ height: 18 }}
                  animate={{
                    height: targetHeight,
                    scale: isHovered ? 1.08 : 1,
                  }}
                  transition={{
                    type: 'spring',
                    stiffness: 220,
                    damping: 20,
                    delay: idx * 0.04,
                  }}
                  className={`preserve-3d relative w-9 sm:w-11 rounded-t-sm bg-gradient-to-b ${frontGradient} ${glowShadow}`}
                >
                  {/* Top Isometric Cap */}
                  <div
                    className={`absolute -top-2.5 left-0 h-2.5 w-full origin-bottom skew-x-[38deg] ${topCapColor} opacity-95`}
                  />
                  {/* Right Extruded Side Wall */}
                  <div
                    className={`absolute -right-2.5 -top-1.5 h-full w-2.5 origin-left skew-y-[52deg] ${sideWallColor}`}
                  />
                  {/* Specular Highlight Edge */}
                  <div className="absolute inset-y-0 left-0 w-[1.5px] bg-white/45" />
                </motion.div>

                {/* X-Axis Base Label */}
                <span className="mt-2.5 text-[10px] font-semibold tracking-wide text-slate-300">
                  {bucket.label}
                </span>
              </div>
            )
          })}
        </motion.div>

        {/* Bottom Legend Bar */}
        <div className="absolute bottom-3 inset-x-4 flex items-center justify-between text-[11px] text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 text-indigo-400" />
            Hardware-accelerated 3D CSS + Framer Spring Physics
          </span>
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-indigo-400" /> Healthy
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-amber-400" /> Tight
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-rose-500" /> Deficit
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}