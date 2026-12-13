# StudioPulse v3 — AI Liquidity & Payment Risk Copilot for Creative Studios

StudioPulse v3 is a deterministic financial operations workspace and liquidity risk copilot for solo freelance designers and 1–5 person creative studios in India, built for **Finance Next Hackathon 2026** (Proton Solutions). Modelled on **Arjun Rao Design Studio, Bengaluru**, it turns scattered deal chat, overdue receivables, 18% GST obligations, and upcoming bills into one real-time cash-position and counterparty-risk view, then stress-tests and rescues cash runway with 1-click 50% UPI milestone splits. It runs entirely in the browser, needs no API keys, and formats every amount in INR (`₹`).

> **Judge's note:** the app works fully offline with no keys. All risk scores, 90-day forecasts, GST reserve checks, and recovery splits run deterministically in the browser. The only optional network feature is AI Deep Parse, which uses a Gemini key you supply and falls back to the local parser on any error.

---

## The Problem & Business Viability

Creative studios lose money in four predictable ways:

1. **Deals are captured in unstructured chat and voice.** A rate agreed on WhatsApp or in a voice note never becomes an invoice unless someone retypes it.
2. **Due dates on printed invoices create an illusion of cash.** Chronic late payers make a ₹65,000 invoice "due in 30 days" look like money in the bank, when it may not arrive for months—colliding silently with rent, payroll, and 18% GSTR-3B filings.
3. **Single-client concentration & payment drift go unnoticed until a crunch hits.** When one client holds >50% of open receivables and drifts past due dates, a 45-day delay wipes out studio runway.
4. **Chasing is manual, and double-billing is easy to miss.** Founders chase full lump-sum payments by hand instead of splitting stalled invoices into immediate UPI milestones, and payments confirmed over chat can be billed twice.

### Unit Economics

| Dimension       | Position                                                                                              |
| --------------- | ----------------------------------------------------------------------------------------------------- |
| Target customer | Solo freelance designers and 1–5 person creative studios in India                                     |
| Pricing         | ₹499/month Solo Plan                                                                                  |
| Time saved      | About 4.5 hours a week (not yet measured)                                                             |
| ROI             | One overdue ₹65,000 invoice recovered pays for about 130 months (roughly 10.9 years) of the ₹499 plan |

---

## Core Capabilities

| Module                                 | What it solves                                                                                     | Deterministic logic                                                                                        |
| -------------------------------------- | -------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Executive Pulse & 45-Day Default Shock | Surfaces 90-day runway, 18% GST readiness, receivables at risk, and 1-click default stress testing | Portfolio risk scoring (`riskScorer.js`) + 90-day delay-adjusted cash projection                           |
| AI Counterparty Risk & Reasoning Trace | Explains which clients threaten solvency and why                                                   | Scores drift (`avgDelayDays`), `>50%` concentration, milestone spikes, missing GSTINs, and bill collisions |
| 1-Click 50% UPI Recovery Plan          | Converts stalled lump-sum invoices into immediate partial liquidity                                | Reducer action `SPLIT_INVOICE_MILESTONE` creates a 50% UPI milestone due today + pre-filled checkout       |
| Command Center & Morning Briefing      | Shows whether this month's cash covers this month's bills                                          | Cash, bills, shortfall and overdue totals computed directly from seeded state                              |
| Live Mic-to-Invoice & WhatsApp Parser  | Turns a spoken or pasted deal into a structured invoice                                            | Rule-based parser for Indian currency forms, dates, and intents (`en-IN` Web Speech API)                   |
| Follow-Up Studio & UPI Checkout        | Chases overdue clients and records payment                                                         | Tone-adaptive WhatsApp reminders and simulated UPI checkout dispatching `MARK_PAID`                        |
| 90-Day Forecast                        | Shows when cash will arrive and when it will run short                                             | Day-by-day projection comparing contractual due dates vs. delay-adjusted reality                           |
| What-If Stress Simulator               | Tests the plan against multi-client late payments                                                  | 60-day scenario engine with ranked recovery moves and 1-click 50% UPI recovery execution                   |
| GST Invoice Print                      | Produces a printable, GST-formatted invoice                                                        | Fixed 18% inclusive tax split (`9% CGST + 9% SGST`) derived from invoice total                             |
| Ledger & Bills                         | Tracks every receivable and upcoming bill                                                          | Status-based totals across the ledger                                                                      |

**Executive Pulse (Default Landing View)**

- Displays four headline treasury and risk KPIs: **90-Day Cash Runway**, **GST Reserve Readiness (18%)**, **Receivables at Risk**, and **Runway Rescued**.
- **Simulate 45-Day Client Default** shocks the largest open counterparty by `+45 days` in one click, recalculating runway compression, bill collisions, and receivables at risk.
- **AI Counterparty Risk & Reasoning Trace** ranks open clients (`0–100` risk score) with bulleted audit explanations (overdue breach, historical drift, `>50%` concentration flag, `>=1.75x` milestone spike, missing B2B GSTIN above ₹50,000).
- **Apply Recovery Plan** splits the highest-risk stalled invoice into an immediate **50% UPI milestone due today**, opens `FollowUpDrawer` + `ClientCheckoutModal`, and renders a before-and-after runway delta and 90-day Reality Curve sparkline.

**Command Center & Morning Briefing**

- Shows ₹48,500 of bank cash against ₹68,500 of upcoming bills, reporting a ₹20,000 shortfall (₹68,500 − ₹48,500) and ₹1,38,000 overdue across 3 seeded invoices.
- Summarises the day's priorities in three collapsible sub-cards alongside the SaaS ROI card.

**Live Mic-to-Invoice & WhatsApp Parser**

- Uses the Web Speech API (`SpeechRecognition` or `webkitSpeechRecognition`) with `lang` set to `en-IN`, exposed as "Speak Deal", with an amber fallback notice in unsupported browsers.
- Parses amounts such as `45k`, `45 thousand`, `1.5 lakh`, `1.5L`, `2 lakhs`, `one lakh fifty thousand` (₹1,50,000), `Rs`, `₹`, `INR` and comma-separated numbers.
- Parses dates in `YYYY-MM-DD`, `DD/MM/YYYY`, month-name and relative forms, recognising `create_invoice`, `mark_paid` and `outgoing_expense`.

**Follow-Up Studio & UPI Checkout**

- Prepares Friendly Nudge, Firm Professional, or Final Notice reminders (plus dedicated 50% UPI recovery milestone copy when split).
- UPI checkout supports GPay, PhonePe, Paytm and BHIM UPI; verification takes 800 ms, returns UTR `#4298104921`, and dispatches `MARK_PAID`.

**90-Day Forecast & What-If Stress Simulator**

- **90-Day Forecast** overlays the delay-adjusted Reality curve onto the Optimistic due-date curve via **Compare Reality**.
- **What-If Simulator** tests custom per-client delays (`0–45d`) or presets (**Key Client +15 Days Late**, **Bad Day: 5 Clients +20 Days Late** — which drops balance to −₹8,000 on `2026-12-10`), ranks recovery moves (+₹65,000 Chase Aarav Mehta, +₹48,500 3% Early-Pay Incentive, +₹22,000 Defer Junior Motion Designer 14 days via `DEFER_DAYS = 14`), and lets you execute **Apply Recovery Plan** directly from the crunch banner or solver cards.

**GST Invoice Print & Ledger**

- Uses GSTIN `29AABCA1234F1Z5`, Place of Supply Karnataka (`29`) and SAC `998314`, splitting 18% inclusive GST into CGST 9% and SGST 9%.
- Lists all six seeded invoices and four upcoming bills; paying `INV-101` takes bank balance from ₹48,500 to ₹1,13,500.

> **Double-Billing Smart Guard:** when a pasted message describes a payment that has already been received (for example, "bhej diye" or "UPI se"), the parser raises a `mark_paid` intent and checks it against the ledger before creating anything. This blocks a second invoice for money that has already arrived.

> **Honesty notes:** the risk scores, forecast, simulator and ROI figures are deterministic rule-based calculations on seeded data, not predictions from a trained ML model. The 4.5-hour time saving has not been measured.

---

## 90-Second Judge Walkthrough

1. **Start on Executive Pulse.** Inspect the 4 headline KPIs (**90-Day Cash Runway**, **GST Reserve Readiness**, **Receivables at Risk**, **Runway Rescued**) and the **AI Counterparty Risk & Reasoning Trace**.
2. **Trigger a 45-Day Default Shock.** Click **Simulate 45-Day Client Default** in the hero banner to see how a +45d delay on the top counterparty compresses runway and exposes bill collisions.
3. **Execute 1-Click 50% UPI Recovery.** Click **Apply Recovery Plan** to split the stalled invoice into a **50% immediate UPI milestone due today**, simulate payment in **Client UPI Checkout** (GPay / PhonePe / Paytm / BHIM UPI), and watch cash on hand, runway delta, and the 90-day Reality sparkline recover.
4. **Open Command Center.** Expand the collapsed **Morning Briefing**, verify the ₹48,500 bank balance vs. ₹68,500 bills (₹20,000 shortfall), and click **Mark Paid** on `INV-101` (Aarav Mehta, ₹65,000) to see Bank Balance move to ₹1,13,500.
5. **Open Invoices** and paste this message into the WhatsApp parser:

   > "Arjun bhai, Rohan Verma (TechSpark Labs) ne 28k bhej diye UPI se just now for pitch deck."

   The Double-Billing Smart Guard flags it as a payment already received. Use **PDF** on any invoice to inspect the 18% GST print view.

6. **Open What-If Simulator** and press **"Bad Day: 5 Clients +20 Days Late"** to see the −₹8,000 shortfall on `2026-12-10` and test **Apply Recovery Plan** against a multi-client crunch.
7. **Open 90-Day Forecast** and toggle **Compare Reality** to inspect the Optimistic vs. Reality curves.
8. **Press Reset** at the top right to restore the seeded baseline state.

---

## Quickstart (No API Keys Required)

Requires Node.js and npm.

```bash
git clone [https://github.com/likith-creator/studiopulse-hackathon.git](https://github.com/likith-creator/studiopulse-hackathon.git)
cd studiopulse-hackathon
npm install
npm run dev
```
