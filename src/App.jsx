import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import {
  Activity,
  FileText,
  LayoutDashboard,
  RotateCcw,
  SlidersHorizontal,
  TrendingUp,
} from 'lucide-react'
import ExecutivePulse from './components/ExecutivePulse.jsx'
import PriorityAlert from './components/PriorityAlert.jsx'
import KpiCards from './components/KpiCards.jsx'
import ReceivablesLedger from './components/ReceivablesLedger.jsx'
import WhatsAppParserPanel from './components/WhatsAppParserPanel.jsx'
import Toast from './components/Toast.jsx'
import FollowUpDrawer from './components/FollowUpDrawer.jsx'
import UpcomingBillsPanel from './components/UpcomingBillsPanel.jsx'
import ForecastView from './components/ForecastView.jsx'
import WhatIfSimulator from './components/WhatIfSimulator.jsx'
import MorningBriefing from './components/MorningBriefing.jsx'
import { useStore, nextInvoiceId } from './store.jsx'
import { formatINR } from './utils/format.js'

const TABS = [
  'Executive Pulse',
  'Command Center',
  'Invoices',
  '90-Day Forecast',
  'What-If Simulator',
]

const TAB_ICONS = {
  'Executive Pulse': Activity,
  'Command Center': LayoutDashboard,
  Invoices: FileText,
  '90-Day Forecast': TrendingUp,
  'What-If Simulator': SlidersHorizontal,
}

const TAB_SUBTITLES = {
  'Executive Pulse':
    '3D liquidity terrain, AI counterparty risk radar & 1-click 50% UPI recovery',
  'Command Center': "Receivables, cash runway and today's operational priorities",
  Invoices: 'Convert WhatsApp & voice deals into GST-ready invoices',
  '90-Day Forecast': 'Day-by-day cash runway from due invoices vs. upcoming bills',
  'What-If Simulator': 'Stress-test multi-client delays and rank recovery moves',
}

export default function App() {
  const { state, dispatch } = useStore()
  const [activeTab, setActiveTab] = useState('Executive Pulse')
  const [message, setMessage] = useState('')
  const [chaseInvoice, setChaseInvoice] = useState(null)

  useEffect(() => {
    if (!message) return
    const timer = setTimeout(() => setMessage(''), 3000)
    return () => clearTimeout(timer)
  }, [message])

  const handleMarkPaid = (invoice) => {
    dispatch({ type: 'MARK_PAID', payload: { id: invoice.id } })
    setMessage(`${invoice.id} marked paid · ${formatINR(invoice.amount)} added to cash`)
  }

  const handleCreateInvoice = (payload) => {
    const id = nextInvoiceId(state.invoices)
    dispatch({ type: 'ADD_INVOICE', payload })
    setMessage(`${id} created · ${formatINR(payload.amount)} added to receivables`)
  }

  const handleReset = () => {
    dispatch({ type: 'RESET' })
    setMessage('StudioPulse ledger reset to baseline state')
  }

  let content
  if (activeTab === 'Executive Pulse') {
    content = (
      <ExecutivePulse
        onChase={setChaseInvoice}
        onMarkPaid={handleMarkPaid}
        onNavigateTab={setActiveTab}
        onShowToast={setMessage}
      />
    )
  } else if (activeTab === 'Command Center') {
    const priorityInvoice =
      state.invoices
        .filter((inv) => inv.status === 'Overdue')
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0] ?? null
    content = (
      <div className="flex flex-col gap-8 text-slate-900">
        <MorningBriefing onOpenSimulator={() => setActiveTab('What-If Simulator')} />
        <PriorityAlert
          invoice={priorityInvoice}
          onMarkPaid={handleMarkPaid}
          onChase={setChaseInvoice}
        />
        <KpiCards />
        <ReceivablesLedger
          invoices={state.invoices}
          onMarkPaid={handleMarkPaid}
          onCreateInvoice={handleCreateInvoice}
          onOpenWhatsApp={() => setActiveTab('Invoices')}
          onChase={setChaseInvoice}
        />
        <UpcomingBillsPanel onShowToast={setMessage} />
      </div>
    )
  } else if (activeTab === 'Invoices') {
    content = (
      <div className="flex flex-col gap-8 text-slate-900">
        <WhatsAppParserPanel
          onCreateInvoice={handleCreateInvoice}
          onMarkPaid={handleMarkPaid}
        />
        <ReceivablesLedger
          invoices={state.invoices}
          onMarkPaid={handleMarkPaid}
          onCreateInvoice={handleCreateInvoice}
          onChase={setChaseInvoice}
        />
      </div>
    )
  } else if (activeTab === '90-Day Forecast') {
    content = (
      <div className="text-slate-900">
        <ForecastView />
      </div>
    )
  } else {
    content = (
      <div className="text-slate-900">
        <WhatIfSimulator onChase={setChaseInvoice} onShowToast={setMessage} />
      </div>
    )
  }

  return (
    <div className="bg-aceternity-grid relative min-h-screen bg-[#060913] text-slate-100">
      {/* Top Ambient Spotlight Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 h-80 bg-gradient-to-b from-indigo-600/15 via-violet-600/5 to-transparent"
      />

      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#060913]/85 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-[1360px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-10">
          <button
            type="button"
            onClick={() => setActiveTab('Executive Pulse')}
            className="flex shrink-0 items-center gap-3 text-left"
          >
            <svg width="34" height="34" viewBox="0 0 32 32" className="shrink-0" aria-hidden="true">
              <defs>
                <linearGradient id="sp-logo-grad" x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse">
                  <stop offset="0" stopColor="#6366f1" />
                  <stop offset="1" stopColor="#10b981" />
                </linearGradient>
              </defs>
              <rect width="32" height="32" rx="9" fill="url(#sp-logo-grad)" />
              <path
                d="M5 17h5l2.5-6 4 11 3-8 2 3h5.5"
                fill="none"
                stroke="#ffffff"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <div className="flex items-center gap-2">
              <span className="text-base font-bold tracking-tight text-white">StudioPulse</span>
              <span className="rounded-md border border-indigo-400/30 bg-indigo-500/15 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-indigo-300">
                v3
              </span>
            </div>
          </button>

          {/* Aceternity Spring-Animated Pill Navigation */}
          <nav
            aria-label="Primary navigation"
            className="flex items-center gap-1 overflow-x-auto rounded-2xl border border-white/10 bg-white/[0.04] p-1 backdrop-blur-md"
          >
            {TABS.map((tab) => {
              const Icon = TAB_ICONS[tab]
              const active = tab === activeTab
              return (
                <button
                  key={tab}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => setActiveTab(tab)}
                  className={`relative inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                    active ? 'text-white' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="active-nav-pill"
                      transition={{ type: 'spring', stiffness: 360, damping: 28 }}
                      className="absolute inset-0 rounded-xl bg-gradient-to-r from-indigo-600/90 to-violet-600/90 shadow-[0_4px_20px_rgba(99,102,241,0.45)]"
                    />
                  )}
                  <span className="relative z-10 inline-flex items-center gap-1.5">
                    {Icon && <Icon className="h-3.5 w-3.5" />}
                    {tab}
                  </span>
                </button>
              )
            })}
          </nav>

          <div className="flex shrink-0 items-center gap-2.5">
            <div className="hidden items-center gap-2 rounded-xl border border-emerald-400/25 bg-emerald-500/10 px-3.5 py-1.5 text-xs sm:flex">
              <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
              <span className="font-medium text-emerald-300">Bank Cash</span>
              <span className="font-bold tabular-nums text-white">
                {formatINR(state.cashOnHand)}
              </span>
            </div>
            <button
              type="button"
              onClick={handleReset}
              title="Reset demo data"
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:border-white/20 hover:bg-white/10 hover:text-white"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Reset</span>
            </button>
          </div>
        </div>
      </header>

      <main className="relative z-10 mx-auto max-w-[1360px] space-y-10 px-4 py-10 sm:px-6 lg:px-10">
        <div className="flex flex-col gap-3 border-b border-white/10 pb-6 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
              {activeTab}
            </h1>
            <p className="mt-1.5 text-sm text-slate-400">{TAB_SUBTITLES[activeTab]}</p>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 font-medium text-slate-300">
              Arjun Rao Design Studio · INR (₹) · 18% GST
            </span>
          </div>
        </div>
        {content}
      </main>

      {message && <Toast message={message} />}
      {chaseInvoice && (
        <FollowUpDrawer
          invoice={chaseInvoice}
          onClose={() => setChaseInvoice(null)}
          onShowToast={setMessage}
        />
      )}
    </div>
  )
}