import { useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  AlertTriangle,
  ArrowRight,
  BrainCircuit,
  CheckCircle2,
  FileWarning,
  Flame,
  Landmark,
  Play,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Zap,
} from 'lucide-react'
import { TODAY, nextInvoiceId, useStore } from '../store.jsx'
import { formatINR } from '../utils/format.js'
import { scorePortfolioRisk } from '../utils/riskScorer.js'
import StatCard from './ui/StatCard.jsx'
import StatusBadge from './ui/StatusBadge.jsx'

const SPRING_TRANSITION = {
  type: 'spring',
  stiffness: 340,
  damping: 28,
}

const AVATAR_PALETTES = [
  'bg-indigo-100 text-indigo-700 border-indigo-200',
  'bg-emerald-100 text-emerald-700 border-emerald-200',
  'bg-amber-100 text-amber-800 border-amber-200',
  'bg-rose-100 text-rose-700 border-rose-200',
  'bg-violet-100 text-violet-700 border-violet-200',
]

function getClientInitials(name = 'CL') {
  const parts = String(name).trim().split(/\s+/)
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

function getAvatarClass(name = '') {
  let hash = 0
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) % AVATAR_PALETTES.length
  }
  return AVATAR_PALETTES[Math.abs(hash)]
}

export default function ExecutivePulse({
  onChase,
  onMarkPaid,
  onNavigateTab,
  onShowToast,
}) {
  const { state, dispatch } = useStore()
  const [simulateDefault, setSimulateDefault] = useState(false)
  const [recoveryResult, setRecoveryResult] = useState(null)

  // Baseline evaluation identifies the largest open counterparty for the 45-day shock
  const baseline = useMemo(
    () =>
      scorePortfolioRisk({
        cashOnHand: state?.cashOnHand,
        invoices: state?.invoices,
        upcomingBills: state?.upcomingBills,
        horizonDays: 90,
      }),
    [state?.cashOnHand, state?.invoices, state?.upcomingBills]
  )

  const shockClientName =
    simulateDefault && baseline.shockTargetClient
      ? baseline.shockTargetClient.client
      : null

  const metrics = useMemo(() => {
    if (!simulateDefault || !shockClientName) return baseline
    return scorePortfolioRisk({
      cashOnHand: state?.cashOnHand,
      invoices: state?.invoices,
      upcomingBills: state?.upcomingBills,
      shockClientName,
      shockExtraDays: 45,
      horizonDays: 90,
    })
  }, [
    baseline,
    simulateDefault,
    shockClientName,
    state?.cashOnHand,
    state?.invoices,
    state?.upcomingBills,
  ])

  const shockAmount =
    simulateDefault && baseline.shockTargetClient
      ? baseline.shockTargetClient.totalOpen
      : 0

  const runwayDelta = metrics.runwayDays - baseline.runwayDays

  const handleToggleSimulation = () => {
    const next = !simulateDefault
    setSimulateDefault(next)
    if (next && baseline.shockTargetClient) {
      onShowToast?.(
        `Stress test active: +45d delay simulated on ${baseline.shockTargetClient.client}`
      )
    } else {
      onShowToast?.('Baseline liquidity forecast restored')
    }
  }

  const handleApplyRecoveryPlan = () => {
    const target = metrics.topRecoveryInvoice
    if (!target) {
      onShowToast?.('No open invoice available to split')
      return
    }

    // If already split, launch the existing 50% UPI milestone directly
    if (target.isRecoveryMilestone) {
      onChase?.({ ...target, autoOpenCheckout: true })
      return
    }
    if (target.hasRecoverySplit) {
      const existingMilestone = (state?.invoices || []).find(
        (inv) => inv.parentInvoiceId === target.id && inv.status !== 'Paid'
      )
      if (existingMilestone) {
        onChase?.({ ...existingMilestone, autoOpenCheckout: true })
        return
      }
    }

    const beforeRunwayDays = metrics.runwayDays
    const beforeTrough = metrics.forecast.adjustedLowestPoint.balance
    const beforePoints = metrics.forecast.points.map((p) => p.adjustedBalance)

    const milestoneId = nextInvoiceId(state?.invoices || [])
    const milestoneAmount = Math.round((Number(target.amount) || 0) * 0.5)
    const milestoneInvoice = {
      ...target,
      id: milestoneId,
      project: `${target.project || 'Retainer'} — 50% UPI Milestone`,
      amount: milestoneAmount,
      dueDate: TODAY,
      status: 'Pending',
      timelineText: 'Due today · 50% UPI Recovery',
      avgDelayDays: 0,
      isRecoveryMilestone: true,
      parentInvoiceId: target.id,
      autoOpenCheckout: true,
    }

    dispatch({
      type: 'SPLIT_INVOICE_MILESTONE',
      payload: { id: target.id, splitRatio: 0.5 },
    })

    if (simulateDefault) {
      setSimulateDefault(false)
    }

    setRecoveryResult({
      client: target.client,
      parentId: target.id,
      milestoneId,
      milestoneAmount,
      beforeRunwayDays,
      beforeTrough,
      beforePoints,
      appliedAt: Date.now(),
    })

    onShowToast?.(
      `Recovery Plan active: ${target.id} split into ${formatINR(milestoneAmount)} UPI milestone (${milestoneId})`
    )
    onChase?.(milestoneInvoice)
  }

  // Mini 90-day Reality Forecast sparkline coordinates for the Recovery Delta card
  const sparkline = useMemo(() => {
    if (!recoveryResult) return null
    const afterPts = metrics.forecast.points.map((p) => p.adjustedBalance)
    const beforePts = recoveryResult.beforePoints
    const allVals = [0, ...afterPts, ...beforePts]
    const minVal = Math.min(...allVals)
    const maxVal = Math.max(...allVals, minVal + 1)
    const w = 220
    const h = 54
    const toPath = (arr) =>
      arr
        .map((v, i) => {
          const x = arr.length <= 1 ? 0 : (i * w) / (arr.length - 1)
          const y = h - 4 - ((v - minVal) / (maxVal - minVal)) * (h - 8)
          return `${x.toFixed(1)},${y.toFixed(1)}`
        })
        .join(' ')
    const zeroY = h - 4 - ((0 - minVal) / (maxVal - minVal)) * (h - 8)
    return {
      w,
      h,
      zeroY,
      beforeLine: toPath(beforePts),
      afterLine: toPath(afterPts),
    }
  }, [recoveryResult, metrics.forecast.points])

  const runwayVariant =
    metrics.runwayDays >= 60 ? 'healthy' : metrics.runwayDays >= 35 ? 'watch' : 'critical'

  const gstVariant =
    metrics.gstCoveragePct >= 95
      ? 'healthy'
      : metrics.gstCoveragePct >= 65
        ? 'watch'
        : 'critical'

  const riskVariant =
    metrics.receivablesAtRisk === 0
      ? 'healthy'
      : simulateDefault || metrics.receivablesAtRisk > metrics.cashOnHand * 0.45
        ? 'critical'
        : 'watch'

  const rescuedDelta = recoveryResult
    ? metrics.runwayDays - recoveryResult.beforeRunwayDays
    : 0

  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={SPRING_TRANSITION}
      className="flex flex-col gap-6"
    >
      {/* 1-Click Hero Stress & Recovery Bar */}
      <div
        className={`relative overflow-hidden rounded-2xl border p-5 transition-colors sm:p-6 ${
          simulateDefault
            ? 'border-rose-300 bg-gradient-to-r from-slate-950 via-slate-900 to-rose-950 text-white shadow-lg shadow-rose-950/15'
            : 'border-slate-200/80 bg-gradient-to-r from-slate-950 via-slate-900 to-indigo-950 text-white shadow-md'
        }`}
      >
        <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-center">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-400/30 bg-indigo-500/15 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-indigo-200">
                <Sparkles className="h-3.5 w-3.5 text-indigo-300" />
                AI Liquidity & Payment Risk Copilot
              </span>
              <StatusBadge
                variant={simulateDefault ? 'critical' : 'healthy'}
                label={
                  simulateDefault
                    ? '45-Day Default Shock Active'
                    : `Ledger As Of ${metrics.today}`
                }
              />
            </div>

            <h2 className="text-xl font-bold tracking-tight text-white sm:text-2xl">
              {simulateDefault && shockClientName
                ? `Stress Alert: ${shockClientName} delayed +45 days (${formatINR(shockAmount)})`
                : 'Arjun Rao Design Studio — Treasury & Receivable Pulse'}
            </h2>

            <p className="max-w-2xl text-xs leading-relaxed text-slate-300 sm:text-sm">
              {simulateDefault
                ? `90-day reality trough drops to ${formatINR(metrics.forecast.adjustedLowestPoint.balance)} (${metrics.runwayDays}d runway). Click Apply Recovery Plan to split 50% into an instant UPI milestone.`
                : 'Deterministic payment drift detection, >50% counterparty concentration scoring, 18% GST reserve readiness, and 1-click UPI recovery.'}
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-3">
            {metrics.topRecoveryInvoice && (
              <button
                type="button"
                onClick={handleApplyRecoveryPlan}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-semibold text-slate-950 shadow-sm transition-all hover:bg-emerald-400 sm:text-sm"
              >
                <Zap className="h-4 w-4" />
                Apply Recovery Plan
              </button>
            )}

            <button
              type="button"
              onClick={handleToggleSimulation}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold shadow-sm transition-all sm:text-sm ${
                simulateDefault
                  ? 'bg-white text-slate-900 hover:bg-slate-100'
                  : 'bg-rose-500 text-white hover:bg-rose-400'
              }`}
            >
              {simulateDefault ? (
                <>
                  <RotateCcw className="h-4 w-4" />
                  Reset Default Shock
                </>
              ) : (
                <>
                  <Flame className="h-4 w-4" />
                  Simulate 45-Day Client Default
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => onNavigateTab?.('What-If Simulator')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-4 py-2.5 text-xs font-semibold text-white backdrop-blur transition-colors hover:bg-white/20 sm:text-sm"
            >
              <Play className="h-3.5 w-3.5" />
              Survival Solver
            </button>
          </div>
        </div>
      </div>

      {/* Animated Before-and-After Recovery Plan Banner */}
      <AnimatePresence>
        {recoveryResult && (
          <motion.div
            key={recoveryResult.appliedAt}
            initial={{ opacity: 0, y: -10, scale: 0.99 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8 }}
            transition={SPRING_TRANSITION}
            className="flex flex-col justify-between gap-4 rounded-2xl border border-emerald-200 bg-gradient-to-r from-emerald-50 via-white to-indigo-50 p-5 shadow-sm lg:flex-row lg:items-center"
          >
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
                <CheckCircle2 className="h-5 w-5" />
              </div>
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-bold text-slate-900">
                    Recovery Plan Applied · {recoveryResult.client} ({recoveryResult.milestoneId})
                  </h3>
                  <StatusBadge
                    variant="healthy"
                    label={`${rescuedDelta >= 0 ? `+${rescuedDelta}` : rescuedDelta} Days Runway Delta`}
                  />
                </div>
                <p className="text-xs text-slate-600">
                  Split <span className="font-semibold">{recoveryResult.parentId}</span> into an immediate{' '}
                  <span className="font-semibold text-emerald-700">
                    50% UPI milestone ({formatINR(recoveryResult.milestoneAmount)})
                  </span>
                  . Reality Forecast Line lifted back to safety.
                </p>
                <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                  <span className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-600">
                    Before: {recoveryResult.beforeRunwayDays}d runway (Trough{' '}
                    {formatINR(recoveryResult.beforeTrough)})
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 text-emerald-600" />
                  <span className="rounded-lg border border-emerald-200 bg-emerald-100/80 px-2.5 py-1 font-bold text-emerald-900">
                    After: {metrics.runwayDays}d runway (Trough{' '}
                    {formatINR(metrics.forecast.adjustedLowestPoint.balance)})
                  </span>
                </div>
              </div>
            </div>

            {sparkline && (
              <div className="flex shrink-0 flex-col items-start gap-1 rounded-xl border border-slate-200/80 bg-white px-3.5 py-2.5 lg:items-end">
                <span className="text-[11px] font-semibold text-slate-500">
                  90-Day Reality Curve (Before vs. After)
                </span>
                <svg
                  width={sparkline.w}
                  height={sparkline.h}
                  viewBox={`0 0 ${sparkline.w} ${sparkline.h}`}
                  className="overflow-visible"
                >
                  <line
                    x1={0}
                    x2={sparkline.w}
                    y1={sparkline.zeroY}
                    y2={sparkline.zeroY}
                    stroke="#cbd5e1"
                    strokeWidth="1"
                    strokeDasharray="4 3"
                  />
                  <polyline
                    points={sparkline.beforeLine}
                    fill="none"
                    stroke="#fb7185"
                    strokeWidth="1.75"
                    strokeDasharray="4 3"
                  />
                  <motion.g
                    initial={{ opacity: 0.3, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={SPRING_TRANSITION}
                  >
                    <polyline
                      points={sparkline.afterLine}
                      fill="none"
                      stroke="#059669"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                    />
                  </motion.g>
                </svg>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* 4 Headline FinTech KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <motion.div layout transition={SPRING_TRANSITION}>
          <StatCard
            eyebrow="90-Day Cash Runway"
            value={`${metrics.runwayDays} Days`}
            subtext={`Burn ~${formatINR(metrics.monthlyBurn)}/mo · Cash ${formatINR(metrics.cashOnHand)}`}
            delta={
              simulateDefault
                ? `${runwayDelta <= 0 ? runwayDelta : `-${Math.abs(runwayDelta)}`}d under +45d shock`
                : `90d delay gap: ${formatINR(metrics.forecast.maxDelayGap)}`
            }
            deltaTone={simulateDefault || metrics.runwayDays < 45 ? 'negative' : 'positive'}
            badge={{
              variant: runwayVariant,
              label:
                runwayVariant === 'healthy'
                  ? 'Healthy'
                  : runwayVariant === 'watch'
                    ? 'Watch'
                    : 'Critical',
            }}
            icon={ShieldCheck}
            highlight={simulateDefault}
          />
        </motion.div>

        <motion.div layout transition={SPRING_TRANSITION}>
          <StatCard
            eyebrow="GST Reserve Readiness"
            value={`${metrics.gstCoveragePct}% Funded`}
            subtext={`Est. GSTR-3B reserve: ${formatINR(metrics.estimatedGstLiability)} (18%)`}
            delta={
              metrics.gstCoveragePct >= 95
                ? 'Ring-fenced for 20th filing'
                : 'Shortfall risk before filing'
            }
            deltaTone={metrics.gstCoveragePct >= 95 ? 'positive' : 'negative'}
            badge={{
              variant: gstVariant,
              label: gstVariant === 'healthy' ? 'Covered' : 'At Risk',
            }}
            icon={Landmark}
          />
        </motion.div>

        <motion.div layout transition={SPRING_TRANSITION}>
          <StatCard
            eyebrow="Receivables at Risk"
            value={formatINR(metrics.receivablesAtRisk)}
            subtext={`Of ${formatINR(metrics.totalOpenReceivables)} total open ledger`}
            delta={
              simulateDefault
                ? `Includes ${formatINR(shockAmount)} shocked`
                : `${metrics.overdueCount} overdue · ${metrics.anomalyCount} flags`
            }
            deltaTone={metrics.receivablesAtRisk > 0 ? 'negative' : 'positive'}
            badge={{
              variant: riskVariant,
              label:
                riskVariant === 'healthy'
                  ? 'Clear'
                  : riskVariant === 'watch'
                    ? 'Elevated'
                    : 'High Exposure',
            }}
            icon={ShieldAlert}
          />
        </motion.div>

        <motion.div layout transition={SPRING_TRANSITION}>
          <StatCard
            eyebrow="Runway Rescued"
            value={`+${metrics.runwayRescuedDays} Days`}
            subtext={
              metrics.topRecoveryInvoice
                ? `50% UPI split (${formatINR(metrics.rescueInflow)}) on ${metrics.topRecoveryInvoice.client}`
                : 'All invoices settled'
            }
            delta="Click to apply 50% UPI recovery"
            deltaTone="positive"
            badge={{
              variant: 'healthy',
              label: 'Solver Ready',
            }}
            icon={Zap}
            highlight={simulateDefault}
            onClick={handleApplyRecoveryPlan}
          />
        </motion.div>
      </div>

      {/* AI Counterparty Risk & Reasoning Trace Card */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm">
        <div className="flex flex-col justify-between gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <BrainCircuit className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-bold text-slate-900">
                  AI Counterparty Risk & Reasoning Trace
                </h3>
                <StatusBadge variant="neutral" label="Deterministic Risk Engine" />
              </div>
              <p className="text-xs text-slate-500">
                Scores payment drift, &gt;50% single-client concentration, milestone/GSTIN anomalies, and upcoming bill collisions
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigateTab?.('90-Day Forecast')}
            className="inline-flex items-center gap-1.5 self-start rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 sm:self-auto"
          >
            View 90-Day Cash Curve
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {metrics.clientProfiles.length === 0 ? (
          <div className="flex items-center gap-3 py-8 text-sm text-slate-600">
            <CheckCircle2 className="h-5 w-5 text-emerald-500" />
            <span>Zero open receivables at risk. All studio invoices are currently settled.</span>
          </div>
        ) : (
          <div className="mt-4 divide-y divide-slate-100">
            <AnimatePresence initial={false}>
              {metrics.clientProfiles.slice(0, 4).map((profile) => {
                const badgeVariant = profile.isShocked ? 'critical' : profile.riskTier
                const hasComplianceFlag = profile.anomalies.some(
                  (a) => a.code === 'MILESTONE_SPIKE' || a.code === 'MISSING_GSTIN'
                )

                return (
                  <motion.div
                    key={profile.client}
                    layout
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={SPRING_TRANSITION}
                    className={`flex flex-col justify-between gap-4 py-4 first:pt-1 last:pb-1 lg:flex-row lg:items-center ${
                      profile.isShocked ? 'rounded-xl bg-rose-50/60 px-3' : ''
                    }`}
                  >
                    <div className="flex items-start gap-3.5">
                      <div
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border text-xs font-bold ${getAvatarClass(
                          profile.client
                        )}`}
                      >
                        {getClientInitials(profile.client)}
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-slate-900">
                            {profile.client}
                          </span>
                          <StatusBadge
                            variant={badgeVariant}
                            label={`Risk Score ${profile.riskScore}/100`}
                          />
                          {profile.hasConcentrationRisk && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800 ring-1 ring-inset ring-amber-200">
                              <AlertTriangle className="h-3 w-3" />
                              {profile.concentrationPct}% Concentration
                            </span>
                          )}
                          {hasComplianceFlag && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700 ring-1 ring-inset ring-indigo-200">
                              <FileWarning className="h-3 w-3" />
                              Anomaly Flag
                            </span>
                          )}
                        </div>

                        <ul className="space-y-1 text-xs text-slate-600">
                          {profile.reasoning.map((line, idx) => (
                            <li key={idx} className="flex items-start gap-1.5">
                              <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-slate-400" />
                              <span>{line}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pl-13 lg:justify-end lg:pl-0">
                      <div className="text-left lg:text-right">
                        <div className="text-sm font-bold tabular-nums text-slate-900">
                          {formatINR(profile.totalOpen)}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {profile.overdueAmount > 0
                            ? `${formatINR(profile.overdueAmount)} overdue · ETA ${profile.latestExpectedDate}`
                            : `Expected ${profile.latestExpectedDate}`}
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        {profile.primaryInvoice && onChase && (
                          <button
                            type="button"
                            onClick={() => onChase(profile.primaryInvoice)}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-indigo-600"
                          >
                            Chase via UPI
                          </button>
                        )}
                        {profile.primaryInvoice && onMarkPaid && (
                          <button
                            type="button"
                            onClick={() => onMarkPaid(profile.primaryInvoice)}
                            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900"
                          >
                            Settle
                          </button>
                        )}
                      </div>
                    </div>
                  </motion.div>
                )
              })}
            </AnimatePresence>
          </div>
        )}
      </div>
    </motion.section>
  )
}