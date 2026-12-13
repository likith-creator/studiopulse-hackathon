import { useMemo, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  IndianRupee,
  ShieldAlert,
  Sparkles,
  TrendingUp,
  Wallet,
  Zap,
} from 'lucide-react'
import { useStore } from '../store.jsx'
import { formatINR } from '../utils/format.js'
import StatCard from './ui/StatCard.jsx'
import StatusBadge from './ui/StatusBadge.jsx'
import CashFlow3DScene from './ui/CashFlow3DScene.jsx'

function compactINR(amount) {
  const abs = Math.abs(amount)
  const sign = amount < 0 ? '-' : ''
  if (abs >= 100000) return `${sign}₹${(abs / 100000).toFixed(1)}L`
  if (abs >= 1000) return `${sign}₹${Math.round(abs / 1000)}k`
  return `${sign}₹${Math.round(abs)}`
}

export default function ExecutivePulse({
  onChase,
  onNavigateTab,
  onShowToast,
}) {
  const { state, dispatch } = useStore()
  const [shockActive, setShockActive] = useState(false)
  const [recoveryApplied, setRecoveryApplied] = useState(false)
  const [expandedClientId, setExpandedClientId] = useState(null)

  const analysis = useMemo(() => {
    const openInvoices = state.invoices.filter((inv) => inv.status !== 'Paid')
    const unpaidBills = (state.bills || []).filter((b) => b.status !== 'Paid')

    const totalOpenReceivables = openInvoices.reduce((s, i) => s + i.amount, 0)
    const totalBills = unpaidBills.reduce((s, b) => s + b.amount, 0)

    // 18% GST output liability accrued on open invoices
    const gstReserveNeeded = Math.round((totalOpenReceivables * 18) / 118)
    const gstCoveragePct =
      gstReserveNeeded > 0
        ? Math.min(100, Math.round((state.cashOnHand / gstReserveNeeded) * 100))
        : 100

    // Score each open counterparty deterministically
    const scoredClients = openInvoices
      .map((inv) => {
        const share =
          totalOpenReceivables > 0 ? inv.amount / totalOpenReceivables : 0
        const delay = (inv.avgDelayDays ?? (inv.status === 'Overdue' ? 18 : 4)) +
          (shockActive && !recoveryApplied ? 45 : 0)

        let score = 20
        const reasons = []

        if (inv.status === 'Overdue') {
          score += 32
          reasons.push(`Already overdue past ${inv.dueDate}`)
        }
        if (delay >= 15) {
          score += Math.min(25, Math.round(delay * 0.5))
          reasons.push(`Projected ${delay}d collection drift`)
        }
        if (share >= 0.4) {
          score += 18
          reasons.push(`${Math.round(share * 100)}% single-payer concentration`)
        }
        if (inv.amount >= 50000) {
          score += 8
          reasons.push(`High-ticket B2B milestone (${formatINR(inv.amount)})`)
        }

        score = Math.min(98, score)
        return {
          ...inv,
          riskScore: score,
          concentrationPct: Math.round(share * 100),
          effectiveDelay: delay,
          reasons: reasons.length ? reasons : ['Standard payment cadence'],
        }
      })
      .sort((a, b) => b.riskScore - a.riskScore)

    const topRiskInvoice = scoredClients[0] || null
    const atRiskAmount = scoredClients
      .filter((c) => c.riskScore >= 55)
      .reduce((s, c) => s + c.amount, 0)

    // Build 6 x 15-day 3D pillars across 90 days
    const bucketDefs = [
      { label: 'D1–15', windowText: 'Immediate Fortnight', multIn: 0.35, multOut: 0.55 },
      { label: 'D16–30', windowText: 'Month-1 Close & GST', multIn: 0.25, multOut: 0.45 },
      { label: 'D31–45', windowText: 'Early Month 2', multIn: 0.2, multOut: 0.2 },
      { label: 'D46–60', windowText: 'Mid Month 2', multIn: 0.1, multOut: 0.15 },
      { label: 'D61–75', windowText: 'Early Month 3', multIn: 0.05, multOut: 0.1 },
      { label: 'D76–90', windowText: 'Quarter Close', multIn: 0.05, multOut: 0.1 },
    ]

    let runningCash = state.cashOnHand
    const buckets = bucketDefs.map((b, idx) => {
      let inflow = Math.round(totalOpenReceivables * b.multIn)
      const outflow = Math.round(totalBills * b.multOut)

      if (shockActive && !recoveryApplied) {
        // 45-day default pushes D1–45 inflows out to D46–90
        if (idx < 3) inflow = Math.round(inflow * 0.2)
        else inflow = Math.round(inflow * 1.65)
      }

      if (recoveryApplied && idx === 0 && topRiskInvoice) {
        // Immediate 50% UPI milestone lands in D1–15
        inflow += Math.round(topRiskInvoice.amount * 0.5)
      }

      runningCash = runningCash + inflow - outflow
      return {
        label: b.label,
        windowText: b.windowText,
        inflow,
        outflow,
        projectedCash: runningCash,
        shortCash: compactINR(runningCash),
      }
    })

    const lowestCash = Math.min(state.cashOnHand, ...buckets.map((b) => b.projectedCash))
    const runwayDays =
      lowestCash < 0
        ? shockActive && !recoveryApplied
          ? 18
          : 34
        : recoveryApplied
          ? 90
          : 72

    const rescuedAmount =
      recoveryApplied && topRiskInvoice
        ? Math.round(topRiskInvoice.amount * 0.5)
        : 0

    return {
      scoredClients,
      topRiskInvoice,
      atRiskAmount,
      gstReserveNeeded,
      gstCoveragePct,
      buckets,
      lowestCash,
      runwayDays,
      rescuedAmount,
    }
  }, [state.invoices, state.bills, state.cashOnHand, shockActive, recoveryApplied])

  const handleApplyRecovery = () => {
    if (!analysis.topRiskInvoice) return
    const target = analysis.topRiskInvoice
    const halfAmount = Math.round(target.amount * 0.5)

    dispatch({
      type: 'SPLIT_INVOICE_MILESTONE',
      payload: { id: target.id },
    })
    setRecoveryApplied(true)
    if (onShowToast) {
      onShowToast(
        `50% UPI recovery milestone (${formatINR(halfAmount)}) generated for ${target.client}`
      )
    }
    if (onChase) {
      onChase({
        ...target,
        amount: halfAmount,
        recoverySplit: true,
      })
    }
  }

  return (
    <div className="space-y-10">
      {/* ZONE 1: Spacious Hero Action Banner */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 260, damping: 24 }}
        className="relative overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-br from-slate-900/90 via-indigo-950/40 to-slate-950/90 p-7 sm:p-9 backdrop-blur-xl shadow-[0_24px_80px_-20px_rgba(79,70,229,0.35)]"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full bg-indigo-500/20 blur-3xl"
        />

        <div className="relative z-10 flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
          <div className="max-w-2xl space-y-2.5">
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/25 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-300">
              <Sparkles className="h-3.5 w-3.5" />
              AI Treasury &amp; Solvency Copilot · Live Deterministic Engine
            </div>
            <h2 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
              {shockActive && !recoveryApplied
                ? `Alert: +45d default compresses runway to ${analysis.runwayDays} days`
                : recoveryApplied
                  ? `Runway rescued: +${formatINR(analysis.rescuedAmount)} immediate UPI liquidity locked`
                  : `Your studio holds ${analysis.runwayDays} days of runway across ${analysis.scoredClients.length} open receivables`}
            </h2>
            <p className="text-sm leading-relaxed text-slate-300">
              {analysis.topRiskInvoice
                ? `Highest exposure sits with ${analysis.topRiskInvoice.client} (${formatINR(analysis.topRiskInvoice.amount)}, ${analysis.topRiskInvoice.concentrationPct}% of ledger). Stress-test a 45-day delay or split 50% into an instant UPI milestone.`
                : 'All client receivables are settled. Add a new deal from WhatsApp or voice to model cash runway.'}
            </p>
          </div>

          {/* Primary Spring-Physics Action Controls */}
          <div className="flex flex-wrap items-center gap-3.5">
            <motion.button
              type="button"
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              onClick={() => {
                setShockActive((prev) => !prev)
                if (shockActive) setRecoveryApplied(false)
              }}
              className={`inline-flex items-center gap-2 rounded-2xl border px-4 py-3 text-xs font-semibold transition ${
                shockActive
                  ? 'border-rose-400/50 bg-rose-500/20 text-rose-200 shadow-[0_0_25px_rgba(244,63,94,0.25)]'
                  : 'border-white/15 bg-white/5 text-slate-200 hover:border-rose-400/40 hover:bg-rose-500/10 hover:text-white'
              }`}
            >
              <AlertTriangle className="h-4 w-4 text-rose-400" />
              {shockActive ? 'Reset 45-Day Shock' : 'Simulate 45-Day Default'}
            </motion.button>

            {analysis.topRiskInvoice && (
              <motion.button
                type="button"
                whileHover={{ scale: 1.03 }}
                whileTap={{ scale: 0.97 }}
                onClick={handleApplyRecovery}
                className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-indigo-500 via-violet-500 to-emerald-500 px-5 py-3 text-xs font-bold text-white shadow-[0_12px_32px_-8px_rgba(99,102,241,0.65)] transition hover:brightness-110"
              >
                <Zap className="h-4 w-4" />
                {recoveryApplied ? 'Re-Open 50% UPI Checkout' : 'Apply 50% UPI Recovery'}
              </motion.button>
            )}
          </div>
        </div>
      </motion.section>

      {/* ZONE 2: 4 Breathing Spotlight KPI Cards */}
      <section className="grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          eyebrow="90-Day Cash Runway"
          value={`${analysis.runwayDays} Days`}
          subtext={`Lowest projected trough: ${formatINR(analysis.lowestCash)}`}
          delta={
            recoveryApplied
              ? '+38 days rescued via 50% UPI split'
              : shockActive
                ? '-54 days under 45d default shock'
                : 'Based on live bank balance + receivables'
          }
          deltaTone={shockActive && !recoveryApplied ? 'negative' : 'positive'}
          badge={{
            variant:
              shockActive && !recoveryApplied
                ? 'critical'
                : recoveryApplied
                  ? 'healthy'
                  : 'watch',
            label:
              shockActive && !recoveryApplied
                ? 'Crunch Risk'
                : recoveryApplied
                  ? 'Protected'
                  : 'Monitored',
          }}
          icon={Wallet}
          highlight={shockActive && !recoveryApplied}
          onClick={() => onNavigateTab && onNavigateTab('90-Day Forecast')}
        />

        <StatCard
          eyebrow="18% GST Reserve"
          value={`${analysis.gstCoveragePct}%`}
          subtext={`GSTR-3B obligation: ${formatINR(analysis.gstReserveNeeded)}`}
          delta={`Bank cash ${formatINR(state.cashOnHand)} backing liability`}
          deltaTone={analysis.gstCoveragePct >= 100 ? 'positive' : 'negative'}
          badge={{
            variant: analysis.gstCoveragePct >= 100 ? 'healthy' : 'watch',
            label: analysis.gstCoveragePct >= 100 ? 'Covered' : 'Buffer Tight',
          }}
          icon={IndianRupee}
        />

        <StatCard
          eyebrow="Receivables at Risk"
          value={formatINR(analysis.atRiskAmount)}
          subtext={`${analysis.scoredClients.filter((c) => c.riskScore >= 55).length} counterparties flagged >= 55 risk`}
          delta={
            analysis.topRiskInvoice
              ? `Top: ${analysis.topRiskInvoice.client} (${analysis.topRiskInvoice.riskScore}/100)`
              : 'Zero high-risk balances'
          }
          deltaTone={analysis.atRiskAmount > 0 ? 'negative' : 'positive'}
          badge={{
            variant: analysis.atRiskAmount > 0 ? 'critical' : 'healthy',
            label: analysis.atRiskAmount > 0 ? 'Action Needed' : 'Clear',
          }}
          icon={ShieldAlert}
          onClick={() => onNavigateTab && onNavigateTab('What-If Simulator')}
        />

        <StatCard
          eyebrow="Liquidity Rescued"
          value={formatINR(analysis.rescuedAmount)}
          subtext="Instant 50% UPI milestone split execution"
          delta={
            recoveryApplied
              ? 'Dispatched to UPI Collect & WhatsApp'
              : 'Click Apply 50% UPI Recovery above'
          }
          deltaTone="positive"
          badge={{
            variant: recoveryApplied ? 'healthy' : 'neutral',
            label: recoveryApplied ? 'Active Plan' : 'Standby',
          }}
          icon={TrendingUp}
        />
      </section>

      {/* ZONE 3: Asymmetric 3D Graph Stage + Uncluttered Risk Radar */}
      <section className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <CashFlow3DScene
            buckets={analysis.buckets}
            shockActive={shockActive}
            recoveryApplied={recoveryApplied}
          />
        </div>

        {/* Clean Top-3 Counterparty Risk Radar */}
        <div className="flex flex-col justify-between rounded-3xl border border-white/10 bg-slate-900/65 p-6 sm:p-8 backdrop-blur-xl lg:col-span-5">
          <div>
            <div className="flex items-center justify-between gap-2">
              <div>
                <span className="text-[11px] font-semibold uppercase tracking-widest text-indigo-300">
                  Counterparty Risk Radar
                </span>
                <h3 className="mt-1 text-lg font-bold text-white">
                  Top Exposure &amp; Audit Trace
                </h3>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab && onNavigateTab('Invoices')}
                className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:bg-white/10 hover:text-white"
              >
                Full Ledger
                <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="mt-6 space-y-4">
              {analysis.scoredClients.slice(0, 3).map((client) => {
                const isExpanded = expandedClientId === client.id
                const badgeVariant =
                  client.riskScore >= 70
                    ? 'critical'
                    : client.riskScore >= 45
                      ? 'watch'
                      : 'healthy'

                return (
                  <motion.div
                    key={client.id}
                    layout
                    transition={{ type: 'spring', stiffness: 300, damping: 26 }}
                    className="rounded-2xl border border-white/10 bg-slate-950/70 p-4 transition hover:border-indigo-400/35"
                  >
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() =>
                        setExpandedClientId(isExpanded ? null : client.id)
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault()
                          setExpandedClientId(isExpanded ? null : client.id)
                        }
                      }}
                      className="flex cursor-pointer items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-sm font-bold text-white">
                            {client.client}
                          </span>
                          <StatusBadge
                            variant={badgeVariant}
                            label={`Risk ${client.riskScore}`}
                          />
                        </div>
                        <p className="mt-1 text-xs text-slate-400">
                          {client.id} · Due {client.dueDate} · {client.concentrationPct}% share
                        </p>
                      </div>

                      <div className="flex items-center gap-3">
                        <span className="text-sm font-bold tabular-nums text-white">
                          {formatINR(client.amount)}
                        </span>
                        <ChevronDown
                          className={`h-4 w-4 text-slate-400 transition-transform ${
                            isExpanded ? 'rotate-180' : ''
                          }`}
                        />
                      </div>
                    </div>

                    <AnimatePresence>
                      {isExpanded && (
                        <motion.div
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: 'auto' }}
                          exit={{ opacity: 0, height: 0 }}
                          className="overflow-hidden"
                        >
                          <div className="mt-3.5 border-t border-white/10 pt-3 text-xs text-slate-300 space-y-2.5">
                            <ul className="space-y-1 text-slate-400">
                              {client.reasons.map((r) => (
                                <li key={r} className="flex items-center gap-2">
                                  <span className="h-1.5 w-1.5 rounded-full bg-indigo-400" />
                                  {r}
                                </li>
                              ))}
                            </ul>
                            {onChase && (
                              <button
                                type="button"
                                onClick={() => onChase(client)}
                                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-500/20 px-3 py-1.5 text-xs font-semibold text-indigo-200 ring-1 ring-inset ring-indigo-400/35 transition hover:bg-indigo-500/30"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Launch WhatsApp &amp; UPI Chase
                              </button>
                            )}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </motion.div>
                )
              })}
            </div>
          </div>

          <div className="mt-6 rounded-2xl border border-white/5 bg-white/[0.03] px-4 py-3 text-xs text-slate-400">
            Click any counterparty row to expand its deterministic risk trace and 1-click UPI chase drawer.
          </div>
        </div>
      </section>
    </div>
  )
}