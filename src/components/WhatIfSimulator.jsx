import { useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { AlertTriangle, ArrowRight, CheckCircle2, ShieldCheck, Zap } from 'lucide-react'
import { TODAY, nextInvoiceId, useStore } from '../store.jsx'
import { formatINR } from '../utils/format.js'
import { scorePortfolioRisk } from '../utils/riskScorer.js'
import { runWhatIfSimulation } from '../utils/whatIfSimulator.js'

const MAX_DELAY = 45
const BAD_DAY_CLIENTS = 5
const BAD_DAY_DELAY = 20
const KEY_CLIENT_DELAY = 15
const HORIZON_DAYS = 60

const W = 640
const H = 240
const PAD_L = 40
const PAD_R = 16
const PAD_T = 16
const PAD_B = 24

const STATUS_CLASSES = {
  Overdue: 'bg-rose-100 text-rose-700',
  Pending: 'bg-amber-100 text-amber-700',
}

export default function WhatIfSimulator({ onChase, onShowToast }) {
  const { state, dispatch } = useStore()
  const [delays, setDelays] = useState({})
  const [recoverySnapshot, setRecoverySnapshot] = useState(null)

  const unpaid = useMemo(
    () => state.invoices.filter((inv) => inv.status !== 'Paid'),
    [state.invoices]
  )

  const result = useMemo(
    () =>
      runWhatIfSimulation({
        cashOnHand: state.cashOnHand,
        invoices: state.invoices,
        upcomingBills: state.upcomingBills,
        delayMap: delays,
        horizonDays: HORIZON_DAYS,
      }),
    [state, delays]
  )

  const portfolioRisk = useMemo(
    () =>
      scorePortfolioRisk({
        cashOnHand: state.cashOnHand,
        invoices: state.invoices,
        upcomingBills: state.upcomingBills,
        horizonDays: 90,
      }),
    [state.cashOnHand, state.invoices, state.upcomingBills]
  )

  const effectiveDelay = (id) => delays[id] || 0

  // Builds a delay map for every unpaid invoice from a per-invoice rule.
  const applyPreset = (delayFor) => {
    const next = {}
    unpaid.forEach((inv, index) => {
      next[inv.id] = delayFor(inv, index)
    })
    setDelays(next)
    setRecoverySnapshot(null)
  }

  const presetReset = () => applyPreset(() => 0)

  const presetKeyClient = () => {
    let largest = null
    for (const inv of unpaid) {
      if (!largest || Number(inv.amount) > Number(largest.amount)) largest = inv
    }
    applyPreset((inv) => (largest && inv.id === largest.id ? KEY_CLIENT_DELAY : 0))
  }

  const presetBadDay = () =>
    applyPreset((_inv, index) => (index < BAD_DAY_CLIENTS ? BAD_DAY_DELAY : 0))

  // Pick the highest-impact stalled invoice eligible for a 50% immediate UPI split
  const primaryRecoveryCandidate = useMemo(() => {
    const chaseMove = result.recoveryMoves?.find((m) => m.type === 'chase' && m.targetInvoice)
    if (chaseMove?.targetInvoice) return chaseMove.targetInvoice
    const sortedByStress = [...unpaid].sort((a, b) => {
      const aStress = (delays[a.id] || 0) * 10000 + (Number(a.amount) || 0)
      const bStress = (delays[b.id] || 0) * 10000 + (Number(b.amount) || 0)
      return bStress - aStress
    })
    return sortedByStress[0] ?? null
  }, [result.recoveryMoves, unpaid, delays])

  const handleApplyRecoveryPlan = (explicitInvoice = null) => {
    const candidate = explicitInvoice ?? primaryRecoveryCandidate
    if (!candidate) {
      onShowToast?.('No open invoice available for recovery split')
      return
    }

    // If this invoice was already split, open its existing 50% UPI milestone directly
    if (candidate.isRecoveryMilestone) {
      onChase?.({ ...candidate, autoOpenCheckout: true })
      return
    }
    if (candidate.hasRecoverySplit) {
      const existingMilestone = state.invoices.find(
        (inv) => inv.parentInvoiceId === candidate.id && inv.status !== 'Paid'
      )
      if (existingMilestone) {
        onChase?.({ ...existingMilestone, autoOpenCheckout: true })
        return
      }
    }

    const beforeRunwayDays = portfolioRisk.runwayDays
    const beforeLowest = result.simulatedLowest.balance
    const beforePoints = result.points.map((p) => ({
      date: p.date,
      balance: p.simulatedBalance,
    }))

    const milestoneId = nextInvoiceId(state.invoices)
    const milestoneAmount = Math.round((Number(candidate.amount) || 0) * 0.5)
    const milestoneInvoice = {
      ...candidate,
      id: milestoneId,
      project: `${candidate.project || 'Retainer'} — 50% UPI Milestone`,
      amount: milestoneAmount,
      dueDate: TODAY,
      status: 'Pending',
      timelineText: 'Due today · 50% UPI Recovery',
      avgDelayDays: 0,
      isRecoveryMilestone: true,
      parentInvoiceId: candidate.id,
      autoOpenCheckout: true,
    }

    dispatch({
      type: 'SPLIT_INVOICE_MILESTONE',
      payload: { id: candidate.id, splitRatio: 0.5 },
    })

    setDelays((prev) => ({
      ...prev,
      [candidate.id]: 0,
      [milestoneId]: 0,
    }))

    setRecoverySnapshot({
      client: candidate.client,
      parentId: candidate.id,
      milestoneId,
      milestoneAmount,
      beforeRunwayDays,
      beforeLowest,
      beforePoints,
      appliedAt: Date.now(),
    })

    onShowToast?.(
      `Recovery Plan applied: ${candidate.id} split into ${formatINR(milestoneAmount)} UPI milestone (${milestoneId})`
    )
    onChase?.(milestoneInvoice)
  }

  const { points, simulatedLowest, hasCrunch, firstCrunchDate, shortfallAmount, recoveryMoves } =
    result
  const count = points.length

  // Scale spans baseline, simulated, and pre-recovery ghost curves
  const ghostBalances = recoverySnapshot
    ? recoverySnapshot.beforePoints.map((p) => p.balance)
    : []
  const balances = [
    ...points.flatMap((p) => [p.baselineBalance, p.simulatedBalance]),
    ...ghostBalances,
  ]
  const rawMin = Math.min(0, ...balances)
  const rawMax = Math.max(0, ...balances)
  const yMin = rawMin
  const yMax = rawMax === rawMin ? rawMin + 1 : rawMax

  const xFor = (i, total = count) =>
    total <= 1 ? PAD_L : PAD_L + (i * (W - PAD_L - PAD_R)) / (total - 1)
  const yFor = (b) => PAD_T + ((yMax - b) / (yMax - yMin)) * (H - PAD_T - PAD_B)
  const zeroY = yFor(0)

  const baselinePolyline = points
    .map((p, i) => `${xFor(i).toFixed(2)},${yFor(p.baselineBalance).toFixed(2)}`)
    .join(' ')
  const simulatedPolyline = points
    .map((p, i) => `${xFor(i).toFixed(2)},${yFor(p.simulatedBalance).toFixed(2)}`)
    .join(' ')
  const preRecoveryPolyline =
    recoverySnapshot && recoverySnapshot.beforePoints.length > 0
      ? recoverySnapshot.beforePoints
          .map(
            (p, i) =>
              `${xFor(i, recoverySnapshot.beforePoints.length).toFixed(2)},${yFor(p.balance).toFixed(2)}`
          )
          .join(' ')
      : ''

  const runwayDelta = recoverySnapshot
    ? portfolioRisk.runwayDays - recoverySnapshot.beforeRunwayDays
    : 0
  const troughDelta = recoverySnapshot
    ? simulatedLowest.balance - recoverySnapshot.beforeLowest
    : 0

  const bannerClass = hasCrunch
    ? 'rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800'
    : 'rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800'

  return (
    <section className="rounded-xl border bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">What-If Cash Stress Simulator</h2>
          <p className="mt-1 text-sm text-slate-500">
            Test late client payments and execute a 1-click 50% UPI recovery plan
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={presetReset}
            className="rounded-full bg-slate-100 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-200"
          >
            Reset (On-Time)
          </button>
          <button
            type="button"
            onClick={presetKeyClient}
            className="rounded-full bg-slate-100 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-200"
          >
            Key Client +15 Days Late
          </button>
          <button
            type="button"
            onClick={presetBadDay}
            className="inline-flex items-center gap-1.5 rounded-full bg-rose-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-rose-700"
          >
            <AlertTriangle className="h-4 w-4" aria-hidden="true" />
            Bad Day: 5 Clients +20 Days Late
          </button>
        </div>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-5">
          {unpaid.length === 0 ? (
            <p className="text-sm text-slate-500">No unpaid invoices to simulate.</p>
          ) : (
            <div className="space-y-3">
              {unpaid.map((inv) => {
                const days = effectiveDelay(inv.id)
                return (
                  <div
                    key={inv.id}
                    className={`rounded-xl border p-4 shadow-sm ${
                      inv.isRecoveryMilestone
                        ? 'border-emerald-200 bg-emerald-50/50'
                        : 'bg-white'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-semibold text-slate-900">{inv.client}</p>
                          {inv.isRecoveryMilestone && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                              <Zap className="h-3 w-3" />
                              50% UPI Split
                            </span>
                          )}
                        </div>
                        <p className="text-sm text-slate-500">
                          {inv.company} · {inv.project}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="font-semibold text-slate-900">
                          {formatINR(Number(inv.amount) || 0)}
                        </p>
                        <span
                          className={`mt-1 inline-block rounded-full px-2 py-0.5 text-xs font-medium ${
                            STATUS_CLASSES[inv.status] || 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {inv.status}
                        </span>
                      </div>
                    </div>
                    <div className="mt-3 flex items-center gap-3">
                      <input
                        type="range"
                        min={0}
                        max={MAX_DELAY}
                        step={1}
                        value={days}
                        onChange={(e) => {
                          const value = Number(e.target.value)
                          setDelays((prev) => ({ ...prev, [inv.id]: value }))
                        }}
                        className="w-full accent-indigo-600"
                        aria-label={`Payment delay for ${inv.client}`}
                      />
                      <span className="shrink-0 rounded-full bg-indigo-50 px-2.5 py-0.5 text-sm font-medium text-indigo-700">
                        +{days}d
                      </span>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>

        <div className="lg:col-span-7">
          <div className={bannerClass}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              {hasCrunch ? (
                <p>
                  <span className="font-semibold">Cash Crunch Warning:</span> Balance drops to{' '}
                  {formatINR(simulatedLowest.balance)} on {firstCrunchDate} (Shortfall:{' '}
                  {formatINR(shortfallAmount)})
                </p>
              ) : (
                <p>
                  <span className="font-semibold">Solvent Across {HORIZON_DAYS} Days</span> (Lowest:{' '}
                  {formatINR(simulatedLowest.balance)})
                </p>
              )}

              {primaryRecoveryCandidate && (
                <button
                  type="button"
                  onClick={() => handleApplyRecoveryPlan(primaryRecoveryCandidate)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-emerald-700"
                >
                  <Zap className="h-3.5 w-3.5" />
                  Apply Recovery Plan
                </button>
              )}
            </div>
          </div>

          {recoverySnapshot && (
            <motion.div
              key={recoverySnapshot.appliedAt}
              initial={{ opacity: 0, y: -8, scale: 0.99 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ type: 'spring', stiffness: 320, damping: 24 }}
              className="mt-4 rounded-xl border border-emerald-200 bg-gradient-to-r from-emerald-50 via-white to-indigo-50 p-4 shadow-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                  <div>
                    <p className="text-sm font-bold text-slate-900">
                      Recovery Plan Executed · {recoverySnapshot.client} ({recoverySnapshot.milestoneId})
                    </p>
                    <p className="text-xs text-slate-600">
                      Split {recoverySnapshot.parentId} into an immediate 50% UPI milestone of{' '}
                      <span className="font-semibold text-emerald-700">
                        {formatINR(recoverySnapshot.milestoneAmount)}
                      </span>{' '}
                      due today.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-600">
                    Before: {recoverySnapshot.beforeRunwayDays}d ({formatINR(recoverySnapshot.beforeLowest)})
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 text-emerald-600" />
                  <span className="rounded-lg border border-emerald-200 bg-emerald-100/80 px-2.5 py-1 font-bold text-emerald-900">
                    After: {portfolioRisk.runwayDays}d (
                    {runwayDelta >= 0 ? `+${runwayDelta}d` : `${runwayDelta}d`} ·{' '}
                    {troughDelta >= 0 ? `+${formatINR(troughDelta)}` : formatINR(troughDelta)})
                  </span>
                </div>
              </div>
            </motion.div>
          )}

          <div className="mt-4 rounded-xl border bg-white p-4">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-sm text-slate-700">
              <div className="flex flex-wrap items-center gap-4">
                <span className="inline-flex items-center gap-2">
                  <span className="inline-block h-0.5 w-6 bg-slate-400" />
                  Baseline (Due Dates)
                </span>
                <span className="inline-flex items-center gap-2">
                  <span className="inline-block h-0.5 w-6 bg-indigo-600" />
                  {recoverySnapshot ? 'Reality Forecast (Recovered)' : 'Simulated Reality'}
                </span>
                {preRecoveryPolyline && (
                  <span className="inline-flex items-center gap-2 text-xs text-rose-600">
                    <span className="inline-block h-0.5 w-6 border-t-2 border-dashed border-rose-400" />
                    Pre-Recovery Path
                  </span>
                )}
              </div>
              {recoverySnapshot && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Curve Lifted Above Crunch
                </span>
              )}
            </div>

            {count > 0 ? (
              <svg
                viewBox={`0 0 ${W} ${H}`}
                className="h-auto w-full"
                role="img"
                aria-label="Baseline vs simulated cash balance"
              >
                <line
                  x1={PAD_L}
                  x2={W - PAD_R}
                  y1={zeroY}
                  y2={zeroY}
                  stroke="#94a3b8"
                  strokeWidth="1"
                  strokeDasharray="6 4"
                />
                <text x={4} y={zeroY + 4} textAnchor="start" fontSize="12" fill="#64748b">
                  ₹0
                </text>

                <polyline
                  points={baselinePolyline}
                  fill="none"
                  stroke="#94a3b8"
                  strokeWidth="2"
                  strokeLinejoin="round"
                />

                {preRecoveryPolyline && (
                  <polyline
                    points={preRecoveryPolyline}
                    fill="none"
                    stroke="#fb7185"
                    strokeWidth="2"
                    strokeDasharray="5 4"
                    strokeLinejoin="round"
                  />
                )}

                <motion.g
                  key={recoverySnapshot ? `rec-${recoverySnapshot.appliedAt}` : 'sim-live'}
                  initial={{ opacity: 0.45, y: recoverySnapshot ? 10 : 0 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ type: 'spring', stiffness: 260, damping: 24 }}
                >
                  <polyline
                    points={simulatedPolyline}
                    fill="none"
                    stroke={recoverySnapshot ? '#059669' : '#4f46e5'}
                    strokeWidth="2.75"
                    strokeLinejoin="round"
                  />

                  {points.map((p, i) =>
                    p.simulatedBalance < 0 ? (
                      <circle
                        key={`neg-${i}`}
                        cx={xFor(i)}
                        cy={yFor(p.simulatedBalance)}
                        r="4"
                        fill="#e11d48"
                      />
                    ) : null
                  )}
                </motion.g>

                <text x={PAD_L} y={H - 6} textAnchor="start" fontSize="12" fill="#64748b">
                  {points[0].date}
                </text>
                {count > 1 && (
                  <text x={W - PAD_R} y={H - 6} textAnchor="end" fontSize="12" fill="#64748b">
                    {points[count - 1].date}
                  </text>
                )}
              </svg>
            ) : (
              <p className="text-sm text-slate-500">No simulation data available.</p>
            )}
          </div>

          {hasCrunch && (
            <div className="mt-4 rounded-xl border bg-white p-4 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-semibold text-slate-900">
                  Auto-Survival Solver — Recommended Moves to Stay Above ₹0
                </h3>
                {primaryRecoveryCandidate && (
                  <button
                    type="button"
                    onClick={() => handleApplyRecoveryPlan(primaryRecoveryCandidate)}
                    className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    <Zap className="h-3.5 w-3.5" />
                    Apply 50% UPI Recovery Plan
                  </button>
                )}
              </div>
              {recoveryMoves.length === 0 ? (
                <p className="mt-2 text-sm text-slate-500">No recovery moves available.</p>
              ) : (
                <div className="mt-3 space-y-3">
                  {recoveryMoves.map((move, i) => {
                    const gain = move.type === 'defer' ? move.cashRelief : move.cashGain
                    const key = `${move.type}-${move.invoiceId ?? move.billName ?? i}-${i}`
                    return (
                      <div key={key} className="rounded-lg border bg-slate-50 p-4">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <p className="font-semibold text-slate-900">{move.title}</p>
                            <p className="mt-1 text-sm text-slate-700">{move.detail}</p>
                          </div>
                          <p className="font-semibold text-emerald-600">+{formatINR(gain)}</p>
                        </div>
                        <div className="mt-3 flex flex-wrap gap-2">
                          {move.type === 'chase' && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleApplyRecoveryPlan(move.targetInvoice)}
                                className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-700"
                              >
                                <Zap className="h-3.5 w-3.5" />
                                Apply Recovery Plan (50% UPI)
                              </button>
                              <button
                                type="button"
                                onClick={() => onChase(move.targetInvoice)}
                                className="rounded-full bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-700"
                              >
                                Chase {move.client} Full
                              </button>
                            </>
                          )}
                          {move.type === 'discount' && (
                            <button
                              type="button"
                              onClick={() => {
                                setDelays((prev) => ({ ...prev, [move.invoiceId]: 0 }))
                                onShowToast(`Simulated: ${move.client} fast-pay discount applied`)
                              }}
                              className="rounded-full bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-700"
                            >
                              Simulate Move
                            </button>
                          )}
                          {move.type === 'defer' && (
                            <button
                              type="button"
                              onClick={() =>
                                onShowToast(
                                  `Simulated: ${move.billName} deferred 14 days (not saved)`
                                )
                              }
                              className="rounded-full bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-700"
                            >
                              Simulate Move
                            </button>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  )
}