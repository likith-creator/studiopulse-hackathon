// Deterministic Counterparty Risk, Behavioral Drift & Anomaly Engine.
// Pure JS: no React, no side effects. Anchored to TODAY and buildForecastSeries.

import { TODAY, buildForecastSeries } from './cashForecast.js'

const DAY_MS = 24 * 60 * 60 * 1000

function normDate(value) {
  return value ? String(value).slice(0, 10) : ''
}

function parseDate(value) {
  const [y, m, d] = normDate(value).split('-').map(Number)
  return Date.UTC(y, m - 1, d)
}

function formatDate(ms) {
  const d = new Date(ms)
  const y = d.getUTCFullYear()
  const m = String(d.getUTCMonth() + 1).padStart(2, '0')
  const day = String(d.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function daysBetween(from, to) {
  return Math.round((parseDate(to) - parseDate(from)) / DAY_MS)
}

function addDays(dateStr, days) {
  return formatDate(parseDate(dateStr) + days * DAY_MS)
}

function median(values) {
  if (!values.length) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid]
}

function tierFromScore(score) {
  if (score >= 65) return 'critical'
  if (score >= 35) return 'watch'
  return 'healthy'
}

export function scorePortfolioRisk({
  cashOnHand = 0,
  invoices = [],
  upcomingBills = [],
  shockClientName = null,
  shockExtraDays = 0,
  horizonDays = 90,
} = {}) {
  const safeCash = Number(cashOnHand) || 0
  const allInvoices = Array.isArray(invoices) ? invoices.filter(Boolean) : []
  const allBills = Array.isArray(upcomingBills) ? upcomingBills.filter(Boolean) : []

  const openInvoices = allInvoices.filter((inv) => inv.status !== 'Paid')
  const paidInvoices = allInvoices.filter((inv) => inv.status === 'Paid')
  const unpaidBills = allBills.filter((bill) => !bill.paid && normDate(bill.dueDate))

  const allAmounts = allInvoices
    .map((inv) => Number(inv.amount) || 0)
    .filter((amt) => amt > 0)
  const medianInvoiceAmount = median(allAmounts)
  const schemaHasGstin = allInvoices.some(
    (inv) => Boolean(inv.gstin || inv.clientGstin || inv.taxId)
  )

  const totalOpenReceivables = openInvoices.reduce(
    (sum, inv) => sum + (Number(inv.amount) || 0),
    0
  )

  // Apply optional default shock to target client's avgDelayDays for forecast simulation
  const effectiveInvoices = openInvoices.map((inv) => {
    const clientName = inv.client || inv.name || 'Unnamed Client'
    const baseDelay = Number(inv.avgDelayDays) || 0
    const isShocked =
      Boolean(shockClientName) &&
      shockExtraDays > 0 &&
      clientName === shockClientName
    return {
      ...inv,
      avgDelayDays: baseDelay + (isShocked ? shockExtraDays : 0),
      _isShocked: isShocked,
      _baseDelay: baseDelay,
    }
  })

  // Score each open invoice on drift, overdue age, milestone spike, and GSTIN hygiene
  const scoredInvoices = effectiveInvoices.map((inv) => {
    const client = inv.client || inv.name || 'Unnamed Client'
    const amount = Number(inv.amount) || 0
    const dueDate = normDate(inv.dueDate) || TODAY
    const daysOverdue = dueDate < TODAY ? Math.max(1, daysBetween(dueDate, TODAY)) : 0
    const effectiveDelay = Number(inv.avgDelayDays) || 0
    const expectedDate =
      dueDate < TODAY
        ? addDays(TODAY, effectiveDelay)
        : addDays(dueDate, effectiveDelay)

    const anomalies = []
    let score = 0

    // 1. Overdue breach weight (up to 40 pts)
    if (daysOverdue > 0) {
      score += Math.min(40, Math.round(20 + daysOverdue * 1.5))
      anomalies.push({
        code: 'OVERDUE_BREACH',
        severity: daysOverdue >= 10 ? 'critical' : 'watch',
        label: `Overdue by ${daysOverdue}d (due ${dueDate})`,
      })
    }

    // 2. Payment drift weight (up to 30 pts)
    if (effectiveDelay > 0) {
      score += Math.min(30, Math.round(effectiveDelay * 1.1))
      if (inv._isShocked) {
        anomalies.push({
          code: 'SIMULATED_DEFAULT',
          severity: 'critical',
          label: `Default shock +${shockExtraDays}d pushes payout to ${expectedDate}`,
        })
      } else if (effectiveDelay >= 10) {
        anomalies.push({
          code: 'PAYMENT_DRIFT',
          severity: effectiveDelay >= 18 ? 'critical' : 'watch',
          label: `Historical payment drift +${effectiveDelay}d past due date`,
        })
      }
    }

    // 3. Milestone spike anomaly (>= 1.75x studio median & >= ₹75,000)
    const isMilestoneSpike =
      allAmounts.length >= 2 &&
      medianInvoiceAmount > 0 &&
      amount >= medianInvoiceAmount * 1.75 &&
      amount >= 75000

    if (isMilestoneSpike) {
      score += 14
      const ratio = (amount / medianInvoiceAmount).toFixed(1)
      anomalies.push({
        code: 'MILESTONE_SPIKE',
        severity: 'watch',
        label: `Milestone spike (${ratio}x studio median invoice)`,
      })
    }

    // 4. B2B GSTIN compliance check on invoices >= ₹50,000
    const hasGstin = Boolean(inv.gstin || inv.clientGstin || inv.taxId)
    const isMissingGstin = amount >= 50000 && !hasGstin
    if (isMissingGstin) {
      score += schemaHasGstin ? 12 : 7
      anomalies.push({
        code: 'MISSING_GSTIN',
        severity: 'watch',
        label: schemaHasGstin
          ? 'Missing client GSTIN on >₹50k B2B invoice'
          : 'Unverified B2B GSTIN on >₹50k invoice',
      })
    }

    const clampedScore = Math.min(99, Math.max(4, score))

    return {
      ...inv,
      client,
      amount,
      dueDate,
      daysOverdue,
      effectiveDelay,
      expectedDate,
      anomalies,
      riskScore: clampedScore,
      riskTier: tierFromScore(clampedScore),
    }
  })

  // Group open invoices by counterparty to evaluate concentration and bill collisions
  const clientMap = new Map()
  for (const inv of scoredInvoices) {
    if (!clientMap.has(inv.client)) {
      clientMap.set(inv.client, {
        client: inv.client,
        totalOpen: 0,
        overdueAmount: 0,
        maxDaysOverdue: 0,
        maxDelayDays: 0,
        latestExpectedDate: inv.expectedDate,
        isShocked: false,
        invoices: [],
        primaryInvoice: inv,
      })
    }

    const entry = clientMap.get(inv.client)
    entry.totalOpen += inv.amount
    if (inv.daysOverdue > 0) {
      entry.overdueAmount += inv.amount
      entry.maxDaysOverdue = Math.max(entry.maxDaysOverdue, inv.daysOverdue)
    }
    entry.maxDelayDays = Math.max(entry.maxDelayDays, inv.effectiveDelay)
    if (inv.expectedDate > entry.latestExpectedDate) {
      entry.latestExpectedDate = inv.expectedDate
    }
    if (inv._isShocked) entry.isShocked = true
    entry.invoices.push(inv)

    if (
      inv.riskScore > entry.primaryInvoice.riskScore ||
      (inv.riskScore === entry.primaryInvoice.riskScore &&
        inv.amount > entry.primaryInvoice.amount)
    ) {
      entry.primaryInvoice = inv
    }
  }

  const uniqueClientCount = clientMap.size

  const clientProfiles = Array.from(clientMap.values())
    .map((entry) => {
      const concentrationPct =
        totalOpenReceivables > 0
          ? Math.round((entry.totalOpen / totalOpenReceivables) * 100)
          : 0

      // >50% reliance on a single payer triggers concentration risk
      const hasConcentrationRisk =
        concentrationPct >= 50 && (uniqueClientCount > 1 || entry.totalOpen >= 100000)

      const maxInvoiceScore = Math.max(...entry.invoices.map((i) => i.riskScore))
      const concentrationBonus = hasConcentrationRisk
        ? 18
        : concentrationPct >= 35
          ? 8
          : 0
      const riskScore = Math.min(99, maxInvoiceScore + concentrationBonus)

      // Identify unpaid bills due before this client's expected payout date
      const collidingBills = unpaidBills
        .filter((bill) => {
          const bDate = normDate(bill.dueDate)
          return bDate >= TODAY && bDate < entry.latestExpectedDate
        })
        .sort((a, b) => (Number(b.amount) || 0) - (Number(a.amount) || 0))

      // Deduplicate invoice anomalies + add concentration flag
      const anomalyMap = new Map()
      if (hasConcentrationRisk) {
        anomalyMap.set('CONCENTRATION_RISK', {
          code: 'CONCENTRATION_RISK',
          severity: 'critical',
          label: `High concentration: ${concentrationPct}% of open receivables (>50% threshold)`,
        })
      }
      for (const inv of entry.invoices) {
        for (const anom of inv.anomalies) {
          if (!anomalyMap.has(anom.code)) {
            anomalyMap.set(anom.code, anom)
          }
        }
      }
      const anomalies = Array.from(anomalyMap.values())

      // Build concise reasoning trace lines for ExecutivePulse
      const reasoning = []
      if (entry.isShocked) {
        reasoning.push(
          `Simulated +${shockExtraDays}d default freezes ${entry.invoices.length} invoice(s) until ${entry.latestExpectedDate}.`
        )
      }
      if (entry.overdueAmount > 0) {
        reasoning.push(
          `Overdue by ${entry.maxDaysOverdue}d with +${entry.maxDelayDays}d behavioral drift, delaying inflow to ${entry.latestExpectedDate}.`
        )
      } else if (entry.maxDelayDays > 0) {
        reasoning.push(
          `Historical payment drift of +${entry.maxDelayDays}d shifts expected settlement to ${entry.latestExpectedDate}.`
        )
      }
      if (hasConcentrationRisk) {
        reasoning.push(
          `Single-payer concentration at ${concentrationPct}% of open ledger amplifies liquidity shock.`
        )
      } else {
        reasoning.push(
          `Accounts for ${concentrationPct}% of open receivables across ${entry.invoices.length} active invoice(s).`
        )
      }
      const flagAnomalies = anomalies.filter(
        (a) => a.code === 'MILESTONE_SPIKE' || a.code === 'MISSING_GSTIN'
      )
      for (const anom of flagAnomalies) {
        reasoning.push(`${anom.label}.`)
      }
      if (collidingBills.length > 0 && (entry.isShocked || entry.overdueAmount > 0 || entry.maxDelayDays >= 10)) {
        const topBill = collidingBills[0]
        reasoning.push(
          `Payout lands after ${topBill.name || 'fixed obligation'} due ${normDate(topBill.dueDate)}.`
        )
      }

      return {
        ...entry,
        concentrationPct,
        hasConcentrationRisk,
        riskScore,
        riskTier: tierFromScore(riskScore),
        anomalies,
        collidingBills,
        reasoning,
      }
    })
    .sort((a, b) => b.riskScore - a.riskScore || b.totalOpen - a.totalOpen)

  // Run deterministic 90-day cash forecast with effective delays
  const forecast = buildForecastSeries({
    cashOnHand: safeCash,
    invoices: effectiveInvoices,
    upcomingBills: allBills,
    horizonDays,
  })

  // Total 90-day outflow burn rate
  const horizonOutflow = forecast.totalExpectedOutflow
  const monthlyBurn =
    horizonOutflow > 0
      ? Math.max(Math.round((horizonOutflow / horizonDays) * 30), 65000)
      : 150000
  const dailyBurn = monthlyBurn / 30

  // 90-Day Cash Runway (days until behavior-adjusted crunch, or total liquidity buffer days)
  let runwayDays
  if (forecast.adjustedFirstCrunchDate) {
    runwayDays = Math.max(1, daysBetween(TODAY, forecast.adjustedFirstCrunchDate))
  } else {
    const minProjectedCash = Math.max(0, forecast.adjustedLowestPoint.balance)
    const bufferDays = Math.round((minProjectedCash + safeCash * 0.35) / Math.max(1, dailyBurn))
    runwayDays = Math.max(12, Math.min(180, bufferDays))
  }

  // Receivables at Risk: overdue + drifting >= 10d + simulated default client
  const receivablesAtRisk = scoredInvoices
    .filter(
      (inv) =>
        inv.daysOverdue > 0 || inv.effectiveDelay >= 10 || inv._isShocked
    )
    .reduce((sum, inv) => sum + inv.amount, 0)

  const overdueCount = clientProfiles.filter((c) => c.overdueAmount > 0).length
  const anomalyCount = scoredInvoices.reduce((sum, inv) => sum + inv.anomalies.length, 0)

  // 18% GST Reserve Readiness
  const explicitGstOutflow = unpaidBills
    .filter((b) => /gst|tax|gstr/i.test(String(b.name || '')))
    .reduce((sum, b) => sum + (Number(b.amount) || 0), 0)

  const taxableVolume =
    paidInvoices.reduce((sum, inv) => sum + (Number(inv.amount) || 0), 0) +
    totalOpenReceivables * 0.5
  const accruedGst18 = Math.round((taxableVolume * 0.18) / 1.18)
  const estimatedGstLiability = Math.max(explicitGstOutflow, accruedGst18)

  // Liquid reserve available after immediate 30-day non-GST fixed obligations
  const nearTermFixedBills = unpaidBills
    .filter(
      (b) =>
        !/gst|tax|gstr/i.test(String(b.name || '')) &&
        daysBetween(TODAY, normDate(b.dueDate)) <= 30
    )
    .reduce((sum, b) => sum + (Number(b.amount) || 0), 0)

  const shockPenalty =
    shockClientName && shockExtraDays > 0
      ? Math.round(
          (clientProfiles.find((c) => c.client === shockClientName)?.totalOpen || 0) *
            0.35
        )
      : 0

  const ringFencedCash = Math.max(0, safeCash - nearTermFixedBills * 0.5 - shockPenalty)
  const gstCoveragePct =
    estimatedGstLiability > 0
      ? Math.min(100, Math.round((ringFencedCash / estimatedGstLiability) * 100))
      : 100

  // Largest open counterparty serves as default 45-day shock candidate
  const shockTargetClient =
    [...clientProfiles].sort((a, b) => b.totalOpen - a.totalOpen)[0] ?? null

  // Runway Rescued via 50% immediate UPI milestone split on top risk / shocked invoice
  const recoveryTargetProfile =
    (shockClientName
      ? clientProfiles.find((c) => c.client === shockClientName)
      : null) ??
    clientProfiles[0] ??
    null

  const topRecoveryInvoice = recoveryTargetProfile?.primaryInvoice ?? null
  const rescueInflow = topRecoveryInvoice
    ? Math.round(topRecoveryInvoice.amount * 0.5)
    : 0
  const runwayRescuedDays =
    rescueInflow > 0 ? Math.max(1, Math.round(rescueInflow / Math.max(1, dailyBurn))) : 0

  return {
    today: TODAY,
    cashOnHand: safeCash,
    totalOpenReceivables,
    monthlyBurn,
    runwayDays,
    estimatedGstLiability,
    gstCoveragePct,
    receivablesAtRisk,
    overdueCount,
    anomalyCount,
    runwayRescuedDays,
    rescueInflow,
    topRecoveryInvoice,
    shockTargetClient,
    scoredInvoices,
    clientProfiles,
    forecast,
  }
}