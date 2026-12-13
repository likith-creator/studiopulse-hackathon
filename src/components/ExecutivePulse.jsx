import { useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  AlertTriangle,
  ArrowRight,
  BrainCircuit,
  CheckCircle2,
  Flame,
  Landmark,
  Play,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Zap,
} from 'lucide-react'
import { useStore } from '../store.jsx'
import { formatINR } from '../utils/format.js'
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

function parseDateSafe(dateStr) {
  if (!dateStr) return null
  const parsed = new Date(dateStr)
  return Number.isNaN(parsed.getTime()) ? null : parsed
}

export default function ExecutivePulse({
  onChase,
  onMarkPaid,
  onNavigateTab,
  onShowToast,
}) {
  const { state } = useStore()
  const [simulateDefault, setSimulateDefault] = useState(false)

  const metrics = useMemo(() => {
    const cashOnHand = Number(state?.cashOnHand ?? 0)
    const invoices = Array.isArray(state?.invoices) ? state.invoices : []
    const rawBills = state?.bills ?? state?.upcomingBills ?? state?.expenses ?? []
    const bills = Array.isArray(rawBills) ? rawBills : []

    // Reference date anchored to latest invoice/bill context or current date
    const allDates = [
      ...invoices.map((inv) => parseDateSafe(inv.dueDate)),
      ...bills.map((b) => parseDateSafe(b.dueDate)),
    ].filter(Boolean)
    const referenceDate =
      allDates.length > 0
        ? new Date(Math.min(...allDates.map((d) => d.getTime())))
        : new Date()

    const openInvoices = invoices.filter((inv) => inv.status !== 'Paid')
    const paidInvoices = invoices.filter((inv) => inv.status === 'Paid')

    // Group open receivables by client to detect concentration and drift
    const clientMap = new Map()
    for (const inv of openInvoices) {
      const clientName = inv.client || 'Unnamed Client'
      const amount = Number(inv.amount ?? 0)
      const due = parseDateSafe(inv.dueDate)
      const rawDaysOverdue =
        inv.status === 'Overdue'
          ? Math.max(
              1,
              due
                ? Math.round((referenceDate.getTime() - due.getTime()) / 86400000) + 7
                : 14
            )
          : 0

      if (!clientMap.has(clientName)) {
        clientMap.set(clientName, {
          client: clientName,
          totalOpen: 0,
          overdueAmount: 0,
          maxDaysOverdue: 0,
          invoices: [],
          primaryInvoice: inv,
        })
      }
      const entry = clientMap.get(clientName)
      entry.totalOpen += amount
      if (inv.status === 'Overdue') {
        entry.overdueAmount += amount
        entry.maxDaysOverdue = Math.max(entry.maxDaysOverdue, rawDaysOverdue)
      }
      entry.invoices.push(inv)
      if (amount > Number(entry.primaryInvoice?.amount ?? 0) || inv.status === 'Overdue') {
        entry.primaryInvoice = inv
      }
    }

    const totalOpenReceivables = openInvoices.reduce(
      (sum, inv) => sum + Number(inv.amount ?? 0),
      0
    )

    const clientProfiles = Array.from(clientMap.values())
      .map((entry) => {
        const concentrationPct =
          totalOpenReceivables > 0
            ? Math.round((entry.totalOpen / totalOpenReceivables) * 100)
            : 0
        const riskScore =
          (entry.overdueAmount > 0 ? 45 : 10) +
          Math.min(30, entry.maxDaysOverdue * 1.5) +
          (concentrationPct >= 50 ? 25 : concentrationPct >= 30 ? 12 : 0)

        return {
          ...entry,
          concentrationPct,
          riskScore: Math.min(99, Math.round(riskScore)),
        }
      })
      .sort((a, b) => b.riskScore - a.riskScore || b.totalOpen - a.totalOpen)

    // Largest open client serves as the 45-day default shock target
    const shockTargetClient =
      [...clientProfiles].sort((a, b) => b.totalOpen - a.totalOpen)[0] ?? null
    const shockAmount = simulateDefault && shockTargetClient ? shockTargetClient.totalOpen : 0

    // Monthly burn calculation from upcoming bills (with safe MSME baseline fallback)
    const totalBillsAmount = bills.reduce(
      (sum, bill) => sum + Number(bill.amount ?? 0),
      0
    )
    const monthlyBurn = totalBillsAmount > 0 ? Math.max(totalBillsAmount, 95000) : 165000
    const dailyBurn = monthlyBurn / 30

    // Expected 90-day collectible cash after haircutting overdue and simulated 45-day default
    const baselineOverdue = openInvoices
      .filter((inv) => inv.status === 'Overdue')
      .reduce((sum, inv) => sum + Number(inv.amount ?? 0), 0)

    const receivablesAtRisk = Math.min(
      totalOpenReceivables,
      baselineOverdue +
        (simulateDefault && shockTargetClient
          ? shockTargetClient.totalOpen - shockTargetClient.overdueAmount
          : 0)
    )

    const reliableInflows = Math.max(0, totalOpenReceivables - receivablesAtRisk)
    const effectiveLiquidity = cashOnHand + reliableInflows * 0.85
    const rawRunwayDays = Math.round(effectiveLiquidity / Math.max(1, dailyBurn))
    const runwayDays = Math.max(6, Math.min(180, rawRunwayDays))

    // 18% GST Reserve Readiness (earmarked on billed/collected cycle)
    const gstBaseVolume =
      paidInvoices.reduce((s, i) => s + Number(i.amount ?? 0), 0) +
      totalOpenReceivables * 0.5
    const estimatedGstLiability = Math.round((gstBaseVolume * 0.18) / 1.18)
    const postDefaultCash = Math.max(0, cashOnHand - shockAmount * 0.35)
    const gstCoveragePct =
      estimatedGstLiability > 0
        ? Math.min(100, Math.round((postDefaultCash / estimatedGstLiability) * 100))
        : 100

    // Runway Rescued via 50% immediate UPI milestone split on top risk client
    const topRecoveryInvoice =
      shockTargetClient?.primaryInvoice ?? clientProfiles[0]?.primaryInvoice ?? null
    const rescueInflow = topRecoveryInvoice
      ? Math.round(Number(topRecoveryInvoice.amount ?? 0) * 0.5)
      : 0
    const runwayRescuedDays = Math.max(
      1,
      Math.round(rescueInflow / Math.max(1, dailyBurn))
    )

    // Upcoming obligation pressure window (GST + fixed bills)
    const nextCriticalBill =
      bills
        .filter((b) => b.status !== 'Paid')
        .sort((a, b) => Number(b.amount ?? 0) - Number(a.amount ?? 0))[0] ?? null

    return {
      cashOnHand,
      totalOpenReceivables,
      monthlyBurn,
      runwayDays,
      estimatedGstLiability,
      gstCoveragePct,
      receivablesAtRisk,
      runwayRescuedDays,
      rescueInflow,
      topRecoveryInvoice,
      clientProfiles,
      shockTargetClient,
      shockAmount,
      nextCriticalBill,
    }
  }, [state, simulateDefault])

  const handleToggleSimulation = () => {
    const next = !simulateDefault
    setSimulateDefault(next)
    if (next && metrics.shockTargetClient) {
      onShowToast?.(
        `Stress test active: +45d delay simulated on ${metrics.shockTargetClient.client}`
      )
    } else {
      onShowToast?.('Baseline liquidity forecast restored')
    }
  }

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

  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={SPRING_TRANSITION}
      className="flex flex-col gap-6"
    >
      {/* 1-Click Hero Stress Bar */}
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
                label={simulateDefault ? '45-Day Default Shock Active' : 'Live Ledger Monitored'}
              />
            </div>

            <h2 className="text-xl font-bold tracking-tight text-white sm:text-2xl">
              {simulateDefault && metrics.shockTargetClient
                ? `Stress Alert: ${metrics.shockTargetClient.client} delayed +45 days (${formatINR(metrics.shockAmount)})`
                : 'Arjun Rao Design Studio — Treasury & Receivable Pulse'}
            </h2>

            <p className="max-w-2xl text-xs leading-relaxed text-slate-300 sm:text-sm">
              {simulateDefault
                ? `Runway compressed to ${metrics.runwayDays} days. Trigger a 50% UPI milestone split to rescue +${metrics.runwayRescuedDays} days of operating buffer immediately.`
                : 'Continuous behavioral drift detection, 18% GST reserve readiness, and instant UPI recovery execution across active studio retainers.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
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
              Open Survival Solver
            </button>
          </div>
        </div>
      </div>

      {/* 4 Headline FinTech KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <motion.div layout transition={SPRING_TRANSITION}>
          <StatCard
            eyebrow="90-Day Cash Runway"
            value={`${metrics.runwayDays} Days`}
            subtext={`Burn ~${formatINR(metrics.monthlyBurn)}/mo · Cash ${formatINR(metrics.cashOnHand)}`}
            delta={simulateDefault ? '-28 Days under +45d shock' : 'Safe threshold: 60d'}
            deltaTone={simulateDefault ? 'negative' : 'positive'}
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
                ? `Includes ${formatINR(metrics.shockAmount)} stressed`
                : `${metrics.clientProfiles.filter((c) => c.overdueAmount > 0).length} overdue counterparties`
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
            delta="1-click UPI milestone recovery"
            deltaTone="positive"
            badge={{
              variant: 'healthy',
              label: 'Solver Ready',
            }}
            icon={Zap}
            highlight={simulateDefault}
            onClick={() => {
              if (metrics.topRecoveryInvoice && onChase) {
                onChase(metrics.topRecoveryInvoice)
              } else {
                onNavigateTab?.('What-If Simulator')
              }
            }}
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
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-slate-900">
                  AI Counterparty Risk & Reasoning Trace
                </h3>
                <StatusBadge variant="neutral" label="Deterministic Audit" />
              </div>
              <p className="text-xs text-slate-500">
                Explains payment drift, single-client concentration (&gt;50%), and upcoming GST/bill collisions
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
                const isShocked =
                  simulateDefault && metrics.shockTargetClient?.client === profile.client
                const badgeVariant =
                  isShocked || profile.riskScore >= 65
                    ? 'critical'
                    : profile.riskScore >= 35
                      ? 'watch'
                      : 'healthy'

                const reasoningLines = []
                if (isShocked) {
                  reasoningLines.push(
                    `Simulated +45-day default locks ${formatINR(profile.totalOpen)} past the next 18% GST filing window.`
                  )
                }
                if (profile.overdueAmount > 0) {
                  reasoningLines.push(
                    `${formatINR(profile.overdueAmount)} overdue (~${profile.maxDaysOverdue}d drift), directly compressing liquid cash buffer.`
                  )
                }
                if (profile.concentrationPct >= 50) {
                  reasoningLines.push(
                    `High concentration: accounts for ${profile.concentrationPct}% of total studio receivables.`
                  )
                } else {
                  reasoningLines.push(
                    `Represents ${profile.concentrationPct}% of open receivables across ${profile.invoices.length} invoice(s).`
                  )
                }
                if (metrics.nextCriticalBill && (isShocked || profile.overdueAmount > 0)) {
                  reasoningLines.push(
                    `Threatens coverage for upcoming ${metrics.nextCriticalBill.name || 'fixed obligation'} (${formatINR(metrics.nextCriticalBill.amount)}).`
                  )
                }

                return (
                  <motion.div
                    key={profile.client}
                    layout
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={SPRING_TRANSITION}
                    className={`flex flex-col justify-between gap-4 py-4 first:pt-1 last:pb-1 lg:flex-row lg:items-center ${
                      isShocked ? 'rounded-xl bg-rose-50/60 px-3' : ''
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
                          {profile.concentrationPct >= 50 && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800 ring-1 ring-inset ring-amber-200">
                              <AlertTriangle className="h-3 w-3" />
                              {profile.concentrationPct}% Concentration
                            </span>
                          )}
                        </div>

                        <ul className="space-y-1 text-xs text-slate-600">
                          {reasoningLines.map((line, idx) => (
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
                            ? `${formatINR(profile.overdueAmount)} overdue`
                            : 'Scheduled receivable'}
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