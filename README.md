<div align="center">

<img src="assets/icon-192.png" alt="HomeBuild Ledger app icon" width="84" height="84">

# HomeBuild Ledger

**A mobile-first construction finance tracker built exclusively for homeowners.**

Budget, funding, loans, bills, dues, partial payments and PDF reports in one calm workspace. Runs **local-first in the browser** with no account or backend, or as a **Supabase-powered cloud app** switched on by one file.

[![CI](https://github.com/Vishnu2702-dev/HomeBuild-Ledger/actions/workflows/check.yml/badge.svg?branch=main)](https://github.com/Vishnu2702-dev/HomeBuild-Ledger/actions/workflows/check.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-2ea44f.svg)](LICENSE)
[![JavaScript](https://img.shields.io/badge/JavaScript-vanilla%20ES2020%2B-f7df1e.svg?logo=javascript&logoColor=black)](#languages-and-tech-stack)
[![Dependencies](https://img.shields.io/badge/dependencies-0-brightgreen.svg)](#languages-and-tech-stack)
[![PWA](https://img.shields.io/badge/PWA-installable%20%26%20offline-153f33.svg)](#two-builds-local-vs-cloud)
[![Supabase](https://img.shields.io/badge/cloud%20sync-Supabase%20(optional)-3ecf8e.svg?logo=supabase&logoColor=white)](#cloud-setup-supabase)

[Problem](#problem) · [Cause](#cause) · [Solution](#solution) · [Features](#features) · [Languages](#languages-and-tech-stack) · [How to use](#how-to-use) · [Quick start](#quick-start) · [Cloud setup](#cloud-setup-supabase) · [Deploy](#deployment)

</div>

![HomeBuild Ledger overview — fictional demo data](docs/screenshots/overview.png)

## Table of contents

- [Problem](#problem)
- [Cause](#cause)
- [Solution](#solution)
- [Features](#features)
- [Screenshots](#screenshots)
- [Languages and tech stack](#languages-and-tech-stack)
- [Two builds: local vs cloud](#two-builds-local-vs-cloud)
- [Quick start](#quick-start)
- [How to use](#how-to-use)
- [Cloud setup (Supabase)](#cloud-setup-supabase)
- [Deployment](#deployment)
- [Security and privacy](#security-and-privacy)
- [Project structure](#project-structure)
- [Checks and quality](#checks-and-quality)
- [Known limitations](#known-limitations)
- [Contributing](#contributing)
- [License and credits](#license-and-credits)

## Problem

Building a house is one of the largest financial commitments a family makes — and it is rarely tracked like one. Over 12–24 months, money moves between a home loan, savings, family support, contractors, material suppliers, labour teams and approvals. Bills arrive before or after payments, suppliers extend credit, contractors take advances in instalments, and the budget keeps changing.

Most homeowners end up juggling WhatsApp messages, bank SMS alerts, paper bills, a notebook and a spreadsheet. The questions that actually matter stay hard to answer:

- **How much is really left?** What remains of the budget after paid bills, open dues and pending loan disbursements?
- **Who has been paid, and how much is still owed?** To which vendor, for which bill, and by when?
- **What does the loan cost?** How much is sanctioned vs received, what is the EMI, and what happens if I prepay?
- **Why did the budget change?** Which stage is over, and who approved the increase?
- **Can I hand my co-borrower or accountant a clean summary?** Without an hour of copy-pasting.

## Cause

Generic expense trackers and accounting suites fail homeowners for a structural reason: **house construction is project-, stage- and party-based finance, not account-based spending.**

1. **Mixed funding sources with different rules.** A home loan has sanction, disbursement, interest, EMI and tenure; family support and savings are interest-free own funds. A flat "income" category cannot model that.
2. **Spending is measured against a staged budget.** Foundation, structure, electrical & plumbing, flooring, interiors and contingency each carry their own share of the budget — and each can overrun independently.
3. **Payments are not binary.** A supplier bill can be on vendor credit and then paid in two or three instalments. Partial payments must reduce what is owed without pretending the bill is settled.
4. **Records are captured on site, on a phone.** Bills are photographed, not typed; anything that needs a laptop, a paid subscription or an accountant's vocabulary gets abandoned by week two.
5. **Tools force a privacy trade-off.** Account-based finance apps demand sign-up and upload data before showing value; offline spreadsheets break easily and cannot remind you, store bills or sync.

Existing options sit at the extremes: **too generic** (personal expense trackers), **too heavy** (builder/contractor ERP with subscriptions and accounting jargon) or **too manual** (a spreadsheet that is not mobile-first and has no bills, payments, reminders or reports).

## Current system

Today, most homeowners piece together four disconnected tools over the course of a build:

- **Spreadsheets (Excel / Google Sheets):** Easy to start, but fragile on a phone at a construction site — no attached bill photos, no partial-payment tracking per vendor, no due reminders and manual formulas that break as stages or budgets change.
- **Chat threads, bank SMS & paper notebooks:** Contractor estimates, material receipts and payment confirmations sit scattered across WhatsApp chats, gallery folders and diaries, making it hard to verify what is already paid versus still owed.
- **Personal expense trackers:** Built for recurring monthly household spending rather than multi-year project budgets, sanctioned vs disbursed loans, vendor credit and construction stages.
- **Contractor / builder ERP software:** Priced and designed for commercial construction teams with GST/accounting workflows and steep setup overhead that an individual homeowner does not need.

## Solution

**HomeBuild Ledger is a finance workspace dedicated to the homeowner's side of a house build.** It follows money the way a build actually happens — budget → funding → paid and credit expenses → dues, instalments and payment records → reports — in an installable, mobile-first web app.

- **Project-centric, zero seeded data.** Each project starts empty with its own budget, stage split, funding, expenses, dues, payments and budget revisions. Switch projects from the sidebar; nothing leaks between projects.
- **Complete funding and loan tracking.** Loans track sanctioned vs received, interest, dates, tenure, recurring payment reminders and a month-by-month amortisation schedule with a prepayment calculator. Family support and personal savings get their own simpler forms.
- **Credit-aware expenses and dues.** Vendor-credit purchases become linked dues; every partial payment is stored individually so remaining balances, payment history and the per-vendor ledger stay exact.
- **Built for site life.** Photograph a bill on your phone, compress it in the browser, preview it from local browser storage or private cloud storage, and generate a one-page A4 PDF to download or share straight from the device.
- **Local-first, cloud-optional.** The public build runs entirely in the browser with IndexedDB — no account, no backend, no Supabase project. Filling one `config.js` enables Supabase Auth, Postgres with row-level security, private Storage and realtime sync. The sign-in screen always keeps a **Use locally on this device** option.
- **No build step, no framework.** Hand-written HTML, CSS and JavaScript served as static files by any host; the PDF libraries and fonts are vendored.

### How the solution maps to the problem

| Homeowner question | What HomeBuild Ledger does |
| --- | --- |
| *How much budget is left?* | **Overview** shows budget vs paid spend, remaining, liquid cash (partial payments on credit bills count as cash out), net cash after open dues, unpaid dues and spend due in the next 7 days. Stage bars warn at 80% and 100%. |
| *Where is the money coming from?* | **Funding & loans** shows sanctioned vs received, pending disbursement, own funds, funding mix and per-source cards. |
| *What will the loan cost?* | **Amortisation schedule** lists every instalment (opening balance, payment, principal, interest, closing balance) and a **prepayment calculator** shows interest saved and months cut. |
| *Who do I owe, and when?* | **Dues timeline** grouped into Overdue / Today / This week / Later, monthly recurring dues, a next-30-days list on Overview and reminders while the app is open. |
| *Did I pay the vendor in full?* | Credit bills stay **On credit** until the final instalment; partial payments are recorded and displayed; the **vendor ledger** aggregates billed, paid and outstanding per vendor. |
| *Why is the budget different now?* | Every budget change requires a reason and is kept as a **budget revision** with previous → new amount, reason and date. |
| *Where are my bills?* | Bill photos (compressed JPEG) and PDFs attached to expenses — stored in IndexedDB locally or a private Supabase Storage bucket in cloud mode. |
| *How do I share progress?* | One-page A4 **PDF built in the browser** with pdf-lib, **Share PDF** through the device share sheet, **CSV export** for Excel/Sheets and a print stylesheet. |
| *Can I try it without an account?* | Yes — the shipped blank `config.js` opens straight into a local workspace with no sign-in, and the cloud build also offers **Use locally on this device**. |

## Features

- **Two builds from one codebase** — blank `config.js` = local-only (IndexedDB, offline, no backend); filled `config.js` = Supabase cloud accounts, sync, storage and live updates.
- **Multi-project ledger** — independent projects with unique names, per-project reset and a remembered active project.
- **Funding and loans** — home / top-up / gold / other loans, family support and personal savings; sanctioned vs received; automatic loan reminders; amortisation and prepayment.
- **Expenses and bills** — categories, stages, payment modes, vendor credit, photo compression, PDF bills, preview, download, edit and delete with Undo.
- **Dues and payments** — full and partial payments, credit settlement without double counting, recurring monthly dues, payment history, vendor ledger and due reminders.
- **Budget control** — stage budget split with sliders, 80% / 100% stage alerts and budget revisions with mandatory reasons.
- **Reports and exports** — range filters, category donut, stage-wise budget vs actual, 6-month trend, budget history, CSV, one-page A4 PDF and native PDF sharing.
- **Polished app experience** — responsive desktop and mobile layouts, dark mode, splash and replay animations, accessible `<dialog>` sheets, inline validation and in-app confirmations.
- **PWA and offline** — installable manifest, service-worker app shell, offline fallback and notification click routing.
- **Security by default** — row-level security on every Supabase table, a private bill bucket with per-user folder policies and no secret keys in the client.

## Screenshots

All screenshots use fictional demo data.

<p align="center">
  <img src="docs/screenshots/mobile-overview.png" width="320" alt="HomeBuild Ledger on a phone">
</p>

| Reports | Funding & loans |
| --- | --- |
| ![Reports screen](docs/screenshots/reports.png) | ![Funding and loans screen](docs/screenshots/funding.png) |
| **Dues & reminders** | **Dark mode** |
| ![Dues and reminders](docs/screenshots/dues.png) | ![Dark mode overview](docs/screenshots/dark-overview.png) |
| **Cloud build — sign-in with local fallback** | **Local-only build — blank `config.js`** |
| ![Sign-in screen with Use locally on this device option](docs/screenshots/sign-in.png) | ![Local workspace overview showing Local workspace and Saved on this device](docs/screenshots/local-overview.png) |

<p align="center">
  <img src="docs/screenshots/mobile-overview.png" width="320" alt="HomeBuild Ledger on a phone">
</p>

## Languages and tech stack

HomeBuild Ledger is deliberately dependency-free: hand-written web platform code with no framework, no bundler and no `npm install` needed to run or deploy the app.

### Languages used

| Language | Used in | What it does |
| --- | --- | --- |
| **HTML5** | `index.html` | App shell, five screens, auth screen, `<dialog>` forms, confirmation page and SVG icon sprite |
| **CSS3** | `styles.css` | Custom-property design system, responsive layout, dark theme, chart styling and print stylesheet |
| **JavaScript (ES2020+, vanilla)** | `app.js` | SPA navigation, IndexedDB data layer, Supabase Auth/REST/Realtime calls, metrics, rendering, bill pipeline, sync, notifications, CSV and PDF export |
| **SQL (PostgreSQL)** | `supabase/schema.sql` | Six tables, constraints, triggers, row-level security, storage policies and Realtime publication for the cloud build |
| **JSON** | `manifest.webmanifest`, `package.json` | PWA metadata, icons and shortcuts; scripts and project metadata |
| **Node.js (JavaScript runtime)** | `server.js` | Zero-dependency static preview server (`npm start`) |
| **YAML** | `.github/workflows/check.yml` | GitHub Actions workflow running syntax checks on every push and pull request |

### Platform APIs, libraries and services

| Area | Technology |
| --- | --- |
| **Browser storage (local build)** | IndexedDB database `homebuild-ledger-local` — stores `projects`, `funds`, `expenses`, `dues`, `due_payments`, `budget_revisions` and `bills`; `localStorage` for preferences |
| **Cloud (optional, cloud build)** | Supabase: Auth (email + password), Postgres via PostgREST, Storage (private `bills` bucket) and Realtime (`postgres_changes`) |
| **PWA / offline** | Web App Manifest, Service Worker, Cache Storage (network-first app shell with offline fallback) |
| **Multi-tab sync** | `BroadcastChannel` + focus/visibility refresh (local mode); Supabase Realtime + `BroadcastChannel` + 15-second polling (cloud mode) |
| **Bills** | Canvas-based JPEG compression in the browser, `Blob` / object URLs (local) and short-lived signed URLs (cloud) |
| **Notifications** | Notifications API + Service Worker `notificationclick`, plus in-app toasts |
| **PDF** | [pdf-lib](https://github.com/Hopding/pdf-lib) + [fontkit](https://github.com/foliojs/fontkit) vendored in `assets/vendor/`, with Manrope TTFs subsetted at export |
| **CAPTCHA (optional)** | Cloudflare Turnstile — loaded only when `captchaSiteKey` is set |
| **Web fonts** | Instrument Serif + Manrope from Google Fonts; falls back to system fonts offline (Manrope is bundled for PDFs) |

## Two builds: local vs cloud

One file — [`config.js`](config.js) — decides how the app boots. Nothing else changes.

| | **Local-only build** (this repository, blank `config.js`) | **Cloud build** (filled `config.js`) |
| --- | --- | --- |
| **Opens on** | The workspace, directly | Supabase sign-in screen, with **Use locally on this device** below the form |
| **Account required** | No | Yes — or choose local mode, remembered in this browser |
| **Data** | This browser's IndexedDB, database `homebuild-ledger-local` | Supabase Postgres, one row set per user, guarded by row-level security |
| **Bill files** | Blobs in the IndexedDB `bills` store, previewed with temporary `blob:` URLs | Private Supabase Storage bucket `bills`, previewed via short-lived signed URLs |
| **Cross-tab updates** | `BroadcastChannel` + refresh on focus | Supabase Realtime + `BroadcastChannel` + 15-second polling |
| **Offline** | Entire ledger works offline after the first load | App shell opens offline; sign-in, data changes and bills need Supabase |
| **Identity in the UI** | `Local workspace` · `Saved on this device` | User name / email · `Live sync connected` / `Auto-sync on` / `Offline — retrying sync` |
| **Profile menu** | Theme, notifications, install, reset project | All of that plus **Sign out** (cloud) or **Connect Supabase** (when using local mode) |
| **Outbound requests** | No backend calls. Google Fonts is the only optional third-party fetch; system fonts are used offline | Configured Supabase project, plus Cloudflare Turnstile only if `captchaSiteKey` is set |

```text
┌────────────────────────────────────────────────────────────────────┐
│ index.html · styles.css · app.js (vanilla JS)                      │
│ Overview · Expenses · Dues · Funding · Reports                     │
└──────────────────────────────────┬─────────────────────────────────┘
                                   │
               ┌───────────────────┴──────────────────┐
               ▼                                      ▼
┌─────────────────────────────┐        ┌─────────────────────────────┐
│ config.js blank             │        │ config.js filled (website)  │
│ Local mode — IndexedDB      │        │ Cloud mode — Supabase       │
│ rows + bill blobs           │        │ Auth · Postgres + RLS       │
│ BroadcastChannel            │        │ Storage · Realtime          │
│ no backend requests         │        │ live cross-device sync      │
└─────────────────────────────┘        └─────────────────────────────┘
```

### How local mode works

- `config.js` ships blank, so the app starts a local workspace immediately: no auth screen, no setup form and no Supabase requests.
- A small data layer emulates the same REST surface the app uses against Supabase (`projects`, `funds`, `expenses`, `dues`, `due_payments`, `budget_revisions` and the `bills` store) on top of IndexedDB, so the rest of the app is unaware of the difference.
- Local mode uses an in-memory pseudo-session (`local-device`) that is never persisted to `localStorage`. If IndexedDB is unavailable (for example in some private-browsing setups), it falls back to in-memory storage for that session and warns that data will not persist.
- On a cloud build, choosing **Use locally on this device** stores `homebuild-ledger-local-mode = '1'` so future visits open local mode directly. **Connect Supabase** in the profile menu returns to the sign-in screen and leaves local data untouched.
- Local data stays in this browser profile, survives reloads and offline use, and is not visible to other devices or browsers. Clearing site data deletes it permanently — CSV and PDF exports are the backup. The app quietly asks the browser to keep its storage persistent when possible. Open tabs stay in step through `BroadcastChannel`.

## Quick start

**Requirements:** Node.js 18 or newer (only for the included preview server) and any modern browser. There is nothing to install — no `npm install`, no build step.

```bash
git clone https://github.com/Vishnu2702-dev/HomeBuild-Ledger.git
cd HomeBuild-Ledger
npm start
# → http://localhost:4173
```

- Use a different port with `PORT=8080 npm start`.
- Open the app over `http://` or `https://` — service workers and notifications do not work from `file://`. Any static host or static server works; `server.js` is a zero-dependency convenience.
- `config.js` is blank in this repository, so the app opens straight into the **local-only workspace** with the full ledger working immediately. To try the cloud build locally, fill `config.js` (see [Cloud setup](#cloud-setup-supabase)) and reload — the sign-in screen appears, with **Use locally on this device** still available underneath.

## How to use

Every screen is reachable from the sidebar on desktop and the bottom navigation on mobile; the primary action button opens the relevant form.

| Screen | What it does |
| --- | --- |
| **Overview** | Budget vs actual with remaining balance, project health, liquid cash (partial payments on credit bills count as cash out), net cash after open dues, loan disbursed / pending disbursement, unpaid dues, due in the next 7 days, stage-wise spend bars, next-30-days payments, recent expenses and a funding snapshot. Crossing 80% or 100% of a stage budget raises a one-time alert. |
| **Expenses** | Search and filter every expense by category, stage and free text. Shows this month's spend, vendor-credit total and top category. Click any row for a detail sheet with bill preview, download, **Edit** and **Delete** (with Undo). |
| **Dues & reminders** | One timeline for loan EMIs, contractor milestones, supplier bills and vendor-credit dues, grouped into Overdue / Today / This week / Later. Filter by type (including **On credit**), pay in full or in part, delete with Undo, review recently paid dues and their payment history, and open the vendor ledger. |
| **Funding & loans** | Sanctioned vs received, pending disbursement, own funds, funding-mix bar and a card per source with progress, dates, next reminder, tenure and edit / remove actions. Loans add a month-by-month amortisation schedule with an optional prepayment calculator. |
| **Reports** | Project to date / Last 30 days / This month filters, total spend, average ticket, budget utilised, category donut, stage-wise budget vs actual, 6-month spend trend, budget revision history, CSV export and a one-page A4 PDF (downloaded or shared). |

### 1. Create your project

- On first run (or first sign-in on a cloud build) with no project yet, the project form opens. Enter a **name**, **location**, **area (sq ft)** and an optional estimated **budget**.
- Entering a budget reveals the **Stage budget split**: sliders and synced % inputs for Foundation, Structure, Electrical & plumbing, Flooring, Interiors and Contingency. The split must total 100% and is prefilled with the typical shares (14% / 31% / 10% / 12% / 28% / 5%), resettable in one tap. These shares drive stage-wise spend on Overview and Reports; with no budget, every stage budget is 0.
- Every new project starts empty: zero spending, dues, funding and totals. Only the active project's figures are shown.
- **Projects sheet** (click the project card at the top of the sidebar):
  - Switch the active project (remembered per user in this browser).
  - **Add project** — name, location, area and budget.
  - **Edit project** — pencil button opens the same form prefilled with **Save changes**.
- **Resetting a project:** to clear the active project's ledger, use **Reset project data** in the profile menu (see step 6).
- **Unique names:** names are trimmed and compared case-insensitively, so one workspace cannot hold two projects with the same name; different users can use the same name.
- **Budget changes need a reason:** if you change a project's budget, a **Reason for budget change** field appears and is required (200 characters max). Saving stores a revision (previous budget, new budget, reason and timestamp) shown in the Budget revisions card on Reports.
- **Stage budget alerts:** while a project has an estimated budget, crossing 80% (heads-up) or 100% (over) of a stage's budget raises an in-app toast and a system notification once per project and stage. Fired thresholds are remembered in this browser and reset when the budget or stage split changes or the project is reset.

### 2. Add funding and loans

Every source is one of six types. The form adapts to the type, and hidden loan-only fields are cleared so they are never saved on own-funds sources.

| Type | Treated as | Fields | Dues behaviour |
| --- | --- | --- | --- |
| **Home loan**, **Top-up loan**, **Gold loan**, **Other** | Loan / interest-bearing funding | Interest rate, sanctioned / target, received so far, approval date, first received date, next due date, next payment amount, loan tenure in months (optional, 1–600), note | Entering both a next due date and amount creates a recurring reminder in Dues (`<name> — loan payment`). Paying that reminder advances the source's next due date by one month and creates the next reminder. |
| **Family support** | Own funds, interest-free | Amount received, received date, note | No interest rate, sanctioned amount, approval date, tenure or reminder. |
| **Personal savings** | Own funds, interest-free | Amount saved / added, first saved on, note | No loan-only fields and no reminder. |

- **Editing:** the pencil button on a funding card opens **Edit funding** prefilled with **Save changes**. Changing name, rate, amounts or dates updates the source and keeps its open reminder in sync. Switching from a loan type to Family support or Personal savings clears the loan-only values and removes the open reminder.
- **Removing:** the trash button asks for confirmation. Removing a source also deletes its open reminder; settled reminders stay in history as standalone paid dues.
- **Cards:** loans show sanctioned vs received progress (Disbursed), approved / received / interest / next due dates, reminder text, tenure and an **Amortisation schedule** button. Family support and savings use a compact own-funds layout without loan metadata.
- **Amortisation schedule:** when a loan has a tenure and a sanctioned (or received) amount, the schedule computes the EMI from the interest rate and lists every instalment's opening balance, payment, principal, interest, closing balance and date. Enter an optional **prepayment** to see the loan cleared earlier at the same EMI, with interest saved and months shaved off. Principal is the sanctioned amount when set, otherwise the amount received.

### 3. Record expenses and bills

- **Adding an expense:** amount, description, purchase date, vendor, category, stage, payment mode (UPI / Bank transfer / Cash / Card) and an optional bill. Categories are Materials, Labour, Contractor, Approvals, Loan EMI and Other. Stages are Foundation, Structure, Electrical & plumbing, Flooring, Interiors, Contingency and Finance / loan.
- **Bought on vendor credit:** turn on **Bought on vendor credit** to disable payment-mode controls. The purchase is saved as **On credit** with no payment mode, and a linked supplier / credit reminder is added to Dues. The optional credit due date defaults to purchase date + 15 days and cannot be earlier than the purchase date.
- **Paying a credit bill:** from Dues, choose **Mark paid**, pick the payment date, amount and mode, and confirm. The amount defaults to the full remaining balance — enter less to record a partial payment.
  - A partial payment on a credit-linked due stays in **On credit** status (no payment mode yet), adds a payment record and reduces the remaining balance; it counts as cash paid out while the bill is still unbilled / on credit. The linked expense converts to paid (never duplicated) only when the due is fully settled, using the mode chosen for that final payment.
  - Every payment, full or partial, is stored in `due_payments` so remaining balances, payment history and the vendor ledger stay accurate across devices.
- **Deleting and Undo:** deleting an expense or an open due asks for confirmation in an in-app dialog. Deleting an expense unlinks any credit reminder (the reminder stays as a standalone due); deleting a due also removes its payment records. The toast then offers **Undo** for about 9 seconds, restoring the deleted rows with their original ids. After 9 seconds, or once you switch project or reload, the delete is final.
- **Editing an expense:** open an expense row and press **Edit**. The form is prefilled with **Save changes** and adds bill controls:
  - Replace the bill with a new file, or tick **Remove attached bill**.
  - Switch paid → credit (creates a linked reminder; optional due date defaults as above) or credit → paid (records the chosen mode and paid date, and removes the open reminder).
  - The previous bill object is deleted from storage only after the update succeeds and any new bill is uploaded; if an upload fails, the previous bill is kept and a warning toast explains what happened.
- **Bills and storage:**
  - Files are stored in IndexedDB at `local/<project_id>/<expense_id>/<timestamp>-<name>` in local mode, or uploaded to the private `bills` bucket at `<user_id>/<project_id>/<expense_id>/<timestamp>-<name>` in cloud mode.
  - Photos and screenshots are compressed in the browser to high-quality JPEG with a maximum long edge of roughly 2200 px (progressively lighter fallbacks for large files) on a white backing, so transparent images stay readable in dark mode. Images the browser cannot decode (for example some HEIC files on desktop) fall back to storing the original when it is 8 MB or smaller.
  - PDFs are kept unchanged and must be 15 MB or smaller; source images up to 25 MB are accepted.
  - The detail sheet shows an image preview or embedded PDF and offers **Download**. Cloud files are fetched through short-lived signed URLs; local files are read from IndexedDB through temporary `blob:` URLs. Replacing a bill, removing it while editing, or resetting the project deletes the stored file in both modes. A deleted expense keeps its bill file so **Undo** still shows the preview.
- **Expense list:** search by item, vendor or note; filter by category and stage. Summary tiles show this month's spend, total on vendor credit and the top category.

### 4. Track dues and payments

- **Add due:** title, amount, due date, type (Contractor, Supplier, Loan EMI, Other), stage, vendor / payee (optional), note and **Repeat monthly**. Adding a due dated today or tomorrow does not alert the person who just entered it.
- **Timeline:** open dues are grouped into Overdue, Today, This week and Later, with group totals and filters (All, Loan EMI, Contractor, Supplier, On credit). Linked items carry an **On vendor credit** or **Funding reminder** tag; monthly repeating dues show **Monthly**. Partially paid dues display the remaining balance plus how much has already been paid.
- **Mark paid (full or partial):** records the payment date, amount paying, mode and an optional note.
  - A standalone due stays open after a partial payment and logs a paid expense for that instalment. Full settlement marks the due paid and logs the final instalment as a paid expense in the matching category and stage (the sum of instalments equals the due amount).
  - A credit-linked due converts its existing expense to paid only on full settlement.
  - A funding-linked due is settled and, when its source still has a due date and amount, advances that source by one month and schedules the next reminder.
  - A monthly due without a funding source spawns next month's open due when fully settled, sharing the same `series_id` and recurrence so repeats continue month after month. Duplicate series / date pairs are skipped, and partial payments never spawn the next month early.
- **History and vendor ledger:** settled dues appear in a **Recently paid** card with the date, mode and every recorded payment. The **Vendor ledger** card derives billed, paid and outstanding balances per vendor from expenses, open standalone dues and payments — open a vendor row for its full history sheet.
- **Editing:**
  - A standalone due opens **Edit due** prefilled with **Save changes** (including vendor, note and monthly repeat).
  - A funding reminder opens **Edit funding** for its source.
  - A vendor-credit reminder opens **Edit expense** for its linked purchase.
  - Editing through the source keeps the reminder and source in sync.

### 5. Read the overview and reports

- **Overview** is the home screen: budget hero, cash position after upcoming dues, loan disbursed / pending, unpaid dues, next-7-days total, stage-wise spend bars, next-30-days payments, recent expenses and a funding-health card. The health badge (On track / Needs attention / Over budget risk) and the stage alerts give an early warning before a stage overshoots.
- **Reports** lets you switch between **Project to date**, **Last 30 days** and **This month**:
  - **Metrics and charts:** total spend, average ticket, budget utilised, category donut, stage-wise budget vs actual (using the project's stage split, or the typical defaults) and a 6-month spend trend.
  - **Budget history:** the **Budget revisions** card compares the original budget with the current budget and lists every revision in reverse order with previous → new amount, reason, change and date.
- **Export CSV:** downloads expenses in the selected range sorted by date with columns Date, Description, Vendor, Category, Stage, Payment mode, Amount (INR), Status (Paid / On credit) and Bill. Files include a UTF-8 BOM so rupee symbols and Indian formatting open cleanly in Excel or Google Sheets.
- **Download PDF:** renders the one-page A4 summary (brand masthead, project name / location, "Prepared" date, summary band, spend-mix donut, stage table and trend chart) into a real PDF in the browser with pdf-lib and downloads it as `homebuild-ledger-report-<range>-<date>.pdf` — no print dialog. Manrope is embedded (subsetted) from `assets/fonts/` so ₹ renders correctly, and the PDF always uses the light palette, even in dark mode. The print stylesheet still exists, so Ctrl+P prints the same layout if you need a paper copy.
- **Share PDF:** builds the same PDF and hands it to the device share sheet (`navigator.share` with files) so it can go straight to mail, chat or a co-borrower. Where file sharing is not supported (most desktop browsers), it downloads the same PDF and says so in the toast.

### 6. Profile menu, notifications and preferences

Open the profile menu (profile button at the bottom of the sidebar, or the avatar at the top right) for:

- **Live sync status:** `Saved on this device` in local mode; in cloud mode `Live sync connected`, `Auto-sync on` (polling fallback) or `Offline — retrying sync`. Remote changes are diffed against the local snapshot and announced with a toast such as `Synced · New expense: …`; in-flight refreshes wait for local mutations and ignore stale responses so a slow request cannot overwrite newer data.
- **Enable notifications:** the button reflects browser state — **Enable notifications**, **Notifications on**, **Notifications blocked** or **Notifications unavailable**. While an app tab is open:
  - **Payment reminders:** open dues that are overdue, due today or due tomorrow are checked at startup, after each sync and once a minute. One combined in-app toast appears (`Payment reminder · Due today: …`), and if permission is granted a system notification is shown with tag `homebuild-ledger-due-reminders`.
  - **No repeats:** each due is remembered per user, project and due date for the current day in `localStorage` (`homebuild-ledger-notified:<userId>`), so later syncs that day do not alert again. Dues added or altered from the current tab are marked seen automatically.
  - **Sync and welcome notifications:** enabling notifications sends a welcome notification; remote changes can also send a system notification tagged `homebuild-ledger-sync`.
  - **Click behaviour:** clicking a payment reminder focuses an open app window (or opens the app) and routes to `#dues`; other notifications focus the app. The `notificationclick` handler lives in `sw.js`.
- **Dark mode:** keeps the warm green identity on a deep green-black canvas across every screen, chart, dialog, bottom sheet and toast. Saved in `localStorage` under `homebuild-ledger-theme`, applied before first paint, and otherwise follows the system `prefers-color-scheme`.
- **Install app:** uses the browser's install prompt when available, or explains how to add the app to your home screen. `manifest.webmanifest` describes the standalone app, icons and shortcuts (Add expense, Dues). `sw.js` precaches the app shell (`index.html`, `styles.css`, `config.js`, `app.js`, vendored PDF libraries, Manrope TTFs, manifest and icons) on install, then fetches same-origin GET requests network-first, caching successful responses and falling back to the cached shell when offline. When `CACHE_NAME` changes, open windows running the previous shell reload once automatically.
- **Reset project data:** asks for in-app confirmation, then permanently deletes the active project's expenses, dues, funding sources, payment records, budget revisions and bill files and sets its budget to 0. The project itself stays and other projects are untouched. In local mode there is no account or cloud row to delete; on a cloud build **Sign out** ends the Supabase session, and in local mode **Connect Supabase** returns to the sign-in screen.
- **Splash and replay animations:** a brand loading screen appears on open and when the logo / **HomeBuild Ledger** wordmark is clicked. Opening or navigating to a screen (including browser Back/Forward and report range changes) replays counters, progress bars, the trend chart and the donut from zero. `prefers-reduced-motion` skips animations to final values, and printing finalizes every value first.
- **Editing and confirmations:** records that can change have explicit edit buttons (projects, funding cards, expense detail rows, standalone dues); linked reminders route to the form that owns them. Every edit dialog is prefilled and its submit button reads **Save changes**. Destructive actions use in-app confirmation dialogs with contextual titles, explanations and labels — never the browser's native `confirm`, `alert` or `prompt`. Forms validate inline, keep the dialog open on errors and clear error states as you type.

**Notifications limitation:** everything runs client-side with no push server. Reminders and sync notifications only arrive while the app is open in a tab or installed window. Background notifications when the app is closed would require a push backend (for example a Supabase Edge Function with Web Push / VAPID).

## Cloud setup (Supabase)

The public repository keeps `config.js` blank. To turn on accounts and cloud sync in a separate deployment (or a local test copy), follow these steps.

### 1. Create the project and run the schema

1. Create a project at [supabase.com](https://supabase.com).
2. Open **Dashboard → SQL Editor → New query** and run the entire contents of [`supabase/schema.sql`](supabase/schema.sql).

The script creates, and is safe to re-run:

- Tables `projects`, `funds`, `expenses`, `dues`, `due_payments` and `budget_revisions`, with checks for valid amounts, payment states and types.
- A case-insensitive unique index on project names per user.
- A trigger that keeps a linked due reminder in the same user and project as its expense or funding source.
- Row-level security policies so every user only reads and writes their own rows.
- A private Storage bucket named `bills` (15 MiB file cap) with per-user folder policies.
- Realtime publication for all six tables so open sessions update live.

### 2. Email sign-in and confirmation links

In **Authentication → Providers**, keep **Email** enabled.

- **Confirm email off:** creating an account signs the user in immediately.
- **Confirm email on:** Supabase emails a confirmation link. Add your app URL under **Authentication → URL Configuration → Redirect URLs** — for example `http://localhost:4173/**` for local development and `https://your-domain.example/**` for production — and set **Site URL** to your app URL.

With confirmation on, a link that returns to the app opens a dedicated confirmation page instead of the login form:

- Valid link → **"Email confirmed"** with the instruction **"Close this tab and go back to the app."** The session is stored, so any app tab still on the sign-in screen opens the workspace automatically, and reopening the app goes straight in.
- Expired or invalid link → **"Link expired"** with the instruction to close the tab and go back to the app to sign in.
- Confirmation parameters are removed from the address bar afterwards. Trying to sign in before confirming shows a pending-confirmation notice.

### 3. Add your public keys

Open **Project Settings → API Keys** and copy the project URL and publishable key (or legacy anon key) into `config.js`:

```js
window.HOMEBUILD_SUPABASE = {
  url: 'https://YOUR-PROJECT.supabase.co',
  anonKey: 'YOUR-PUBLISHABLE-OR-ANON-KEY',
  captchaSiteKey: '', // optional — see step 4
};
```

Only the public anon / publishable key belongs in the browser — row-level security protects all data. Never put a service-role, secret or `sb_secret_…` key in `config.js`, the app or the repository.

There is no in-app setup form: `config.js` is the switch. Left blank, the build is local-only; filled in, it turns on accounts and cloud sync. Fill `config.js` **only in the copy you deploy** — keep the public repository blank (see [Deployment](#deployment)).

### 4. Optional: require CAPTCHA (Cloudflare Turnstile)

Supabase can require a CAPTCHA token on signup and password sign-in. The app has built-in Turnstile support that activates only when `captchaSiteKey` is set:

1. In the [Cloudflare dashboard](https://dash.cloudflare.com/) open **Turnstile → Add widget**, add your local and deployed origins, and copy the **site key**.
2. Put the site key in `config.js` as `captchaSiteKey`. This key is public.
3. In Supabase **Authentication → Attack Protection → CAPTCHA**, enable CAPTCHA protection, choose **Turnstile** and paste the **secret key** there. The secret key never goes in this repository.
4. Keep **Confirm email** on under **Authentication → Providers → Email**.

The sign-in / create-account form renders the Turnstile widget, blocks submission until it is solved, sends `gotrue_meta_security.captcha_token` with `/auth/v1/signup` and password grant requests, and resets the widget after every attempt (including expired tokens and failed logins). With `captchaSiteKey` blank, no third-party CAPTCHA script is loaded and the form works as before.

### 5. Start the app

```bash
npm start   # → http://localhost:4173
```

With `config.js` filled, the app opens on the sign-in screen, with **Use locally on this device** underneath. Notifications require a secure context (`https://` or `http://localhost`) and permission from the user.

## Deployment

The app is a static SPA with relative paths, so any static host serves it as-is — no build step and no `server.js`. The same code is published as two builds, distinguished only by `config.js`:

| Build | Where | `config.js` | What visitors get |
| --- | --- | --- | --- |
| **Open-source / local build** | Public GitHub repo and, optionally, GitHub Pages | Blank | Opens directly into a local-only workspace. No sign-in, no backend, no Supabase requests. |
| **Website / cloud build** | Your own hosting (separate folder, branch or static host) | Filled with your Supabase URL, publishable key and optional Turnstile site key | Supabase sign-in and cloud sync, plus **Use locally on this device** as a fallback. |

### 1. Publish the open-source repository (local-only build)

1. Push this repository to a public GitHub repo with `config.js` left blank. The public code is immediately a working, self-contained app.
2. Optionally enable **Settings → Pages → Deploy from a branch → `main` / `(root)`** to host the local-only build at `https://<user>.github.io/<repo>/`. Visitors use the full ledger in their browser with no setup and nothing sent to a backend.

### 2. Publish the Supabase website build

1. Create a Supabase project and run `supabase/schema.sql` there (see [Cloud setup](#cloud-setup-supabase)). Use a dedicated project for the public website rather than mixing it with unrelated data.
2. In **Authentication → URL Configuration**, set **Site URL** to your website URL and add your website origin (plus `http://localhost:4173/**` while developing) to **Redirect URLs**.
3. Fill `config.js` **only in the copy you deploy** — for example in a separate folder, on a deployment branch, or through your host's build step — with that project's URL, publishable key and optional Turnstile site key. Keep `config.js` blank on the public repository's default branch.
4. Deploy that copy to any static host (GitHub Pages from a deployment branch, Netlify, Cloudflare Pages, Vercel, etc.).
5. Open the deployed site, create an account, confirm the email (or sign in directly if confirmation is off) and add fictional data if you want a showcase project.
6. In the Supabase project, keep email confirmation and CAPTCHA on, consider disabling open sign-ups or adding rate limits once your own account exists, and set usage alerts. Visitors can create accounts and edit their own data; row-level security keeps each account isolated.

### Checklist before publishing

- [ ] `config.js` in the public repository is blank (no URL, key or site key).
- [ ] No `service_role` / `sb_secret_…` key exists anywhere in the working tree or Git history.
- [ ] If you publish the cloud build, `supabase/schema.sql` has been run there; RLS is enabled on all six tables and the `bills` bucket is private.
- [ ] Auth **Site URL** and **Redirect URLs** list only your real origins.
- [ ] Screenshots and seed data are fictional.
- [ ] Internal notes, `.DS_Store`, logs and local environment files are not committed.

## Security and privacy

- **Tables:** `projects`, `funds`, `expenses`, `dues`, `due_payments` and `budget_revisions`; `funds`, `expenses`, `dues`, `due_payments` and `budget_revisions` are scoped to the signed-in user and active project, with `due_payments` cascading when their due is deleted.
- **Constraints:** project names are unique per user (case-insensitive, trimmed); credit expenses must have no payment mode and paid expenses must have one; amounts must be positive; loan tenure is 0–600 months (0 meaning unset); due recurrence is `none` or `monthly`; payment amounts must be positive; budget revision reasons are required and 200 characters max; a trigger rejects a due linked to an expense or funding source from another project or user.
- **Row-level security:** all six tables require `auth.uid() = user_id` plus ownership of the referenced project for reads and writes. Realtime honours the same policies.
- **Storage:** the `bills` bucket is private, with select / insert / update / delete policies restricted to objects under the signed-in user's own top-level folder. Files are read through short-lived signed URLs.
- **Public repository and client key:** `config.js` ships blank, so the repository contains no Supabase credentials and the app runs local-only. When you fill `config.js` for the cloud build, only the publishable / anon key is placed in the browser; that key is designed to be public, and row-level security is the boundary that keeps each account's ledger private. Never put a `service_role` / `sb_secret_…` key in the client or repository.
- **Local mode isolation:** with a blank config the app makes no Supabase requests — no auth calls, no REST calls, no Realtime socket and no CAPTCHA script. Local data lives in this browser's IndexedDB for this origin, scoped to the fixed local workspace id (`local-device`); it is not encrypted at rest beyond the browser's own storage protections.
- **CAPTCHA (optional):** when `captchaSiteKey` is set, the auth form loads Cloudflare Turnstile, shows the widget, blocks submission until solved and sends the token with signup and password sign-in. The secret key stays in Supabase. With the site key blank, no third-party CAPTCHA script is loaded.
- **Session handling:** the user's JWT authorises requests and refreshes shortly before expiry; a failed refresh signs the user out cleanly and stops sync. Local mode uses an in-memory pseudo-session (`local-device`) that is never stored in `localStorage` and is dropped when you switch to **Connect Supabase**.
- **Rendering:** all user-entered text is HTML-escaped before templating; CSV fields are escaped and quoted. The static server accepts only `GET` / `HEAD`, confines requests to files inside the project folder and sends basic security headers.
- **Browser storage:** `homebuild-ledger-session` (Supabase session, cloud mode only), `homebuild-ledger-project` (last active project per user / local device), `homebuild-ledger-theme`, `homebuild-ledger-notified:<userId>` (daily reminder de-duplication), `homebuild-ledger-stage-alerts:<userId>:<projectId>` (fired 80% / 100% stage thresholds, keyed to budget and stage split) and `homebuild-ledger-local-mode` (`'1'` when this browser chose local mode on a cloud build). Local-mode ledger rows and bill files live in IndexedDB database `homebuild-ledger-local` (stores `projects`, `funds`, `expenses`, `dues`, `due_payments`, `budget_revisions` and `bills`, each bill holding a `blob`). If IndexedDB is blocked, the app falls back to in-memory storage for that session and warns that data will not persist. The old v1 key `homebuild-ledger-v1` is removed on startup.

## Project structure

```text
homebuild-ledger/
├── index.html               App shell, five screens, dialogs, confirmation page and auth screen
├── styles.css               Design system, responsive layout, dark theme, dialogs and print styles
├── app.js                   Local IndexedDB backend, Supabase auth/data layer, metrics, rendering, forms, bills, sync, notifications
├── config.js                Build switch: blank = local-only build; filled = Supabase cloud build (URL, publishable key, optional Turnstile site key)
├── server.js                Tiny zero-dependency static file server
├── manifest.webmanifest     PWA metadata, icons and shortcuts
├── sw.js                    App-shell cache, offline fallback and notification click handler
├── package.json             start / dev / check scripts and project metadata
├── LICENSE                  MIT license
├── THIRD_PARTY_NOTICES.md   Vendored libraries, fonts and their licenses
├── docs/
│   └── screenshots/         README screenshots (fictional demo data)
├── .github/
│   └── workflows/check.yml  CI syntax check on pushes and pull requests
├── supabase/
│   └── schema.sql           Tables, constraints, triggers, RLS, storage policies, Realtime publication
└── assets/
    ├── icon.svg             Scalable app icon (favicon + manifest)
    ├── icon-192.png         PWA icon (192×192)
    ├── icon-512.png         PWA icon (512×512, also maskable)
    ├── apple-touch-icon.png iOS home-screen icon (180×180)
    ├── vendor/              pdf-lib + fontkit (vendored) for direct PDF downloads
    └── fonts/               Manrope TTFs embedded into generated PDFs (SIL OFL 1.1, see OFL.txt)
```

## Checks and quality

```bash
npm run check   # syntax-checks app.js, sw.js and server.js with node --check
```

The same check runs in GitHub Actions on every push to `main` and on pull requests (`.github/workflows/check.yml`).

### Manual smoke test

**Local-only build (blank `config.js`)**

1. Load the app and confirm it opens straight into the workspace with **Local workspace / Saved on this device** — no sign-in screen. Create a project and confirm every figure starts at zero.
2. Add a savings source, a loan with a next due date and amount, a paid expense with a bill photo and a PDF, and a credit expense.
3. Edit a record from its edit button; pay a due partially and then in full; pay a credit bill in two instalments; add a monthly due and settle it to see next month appear; open a loan's amortisation schedule.
4. Delete an expense and a due, then press **Undo** on the toast; change the project budget and check the revision on Reports.
5. Reload the page and confirm everything — including bill previews — is still there; open DevTools → Network and confirm no Supabase requests; go offline and add another expense.
6. Open the app in a second tab and watch a change made in one tab appear in the other with a `Synced · …` toast. Export CSV and PDF. Reset a project and confirm its data and bills are cleared.

**Cloud build (filled `config.js`)**

1. Confirm the sign-in screen appears with **Use locally on this device** underneath. Create an account and confirm the email (or sign in directly if confirmation is off).
2. Repeat steps 1–5 of the local test for a cloud account; open a second tab and watch live sync; use **Connect Supabase** from a local workspace to return to sign-in without losing local data.

## Known limitations

- **Notifications need an open tab.** There is no push server, so payment reminders and sync notifications arrive only while the app is open in a tab or installed window.
- **Local mode is per browser and per origin.** Clearing site data, using a private window that wipes storage, or switching device/browser loses or hides the local ledger. CSV / PDF exports are the backup — there is no cloud copy unless you run the cloud build.
- **Cloud mode needs a connection to write.** The app shell opens offline, but sign-in, saving expenses, bills and payments require Supabase.
- **Bills are capped at 15 MB for PDFs** (source images up to 25 MB; local mode storage is bounded by the browser's IndexedDB quota).
- **PDF reports are one-page A4 summaries** designed for sharing, not statutory accounting statements.
- **Currency is Indian Rupees (₹)** with Indian digit grouping throughout.

## Contributing

Contributions, bug reports and feature suggestions are welcome.

1. Fork the repository and create a branch from `main`.
2. Keep the stack dependency-free (vanilla HTML / CSS / JS, no build step) and leave `config.js` blank.
3. Run `npm run check` and manually smoke-test both builds if you touch shared logic.
4. Never commit real personal data, bills, keys or screenshots of a real ledger — use fictional demo data.
5. Open a pull request describing the problem and the change.

Please report security issues privately rather than opening a public issue.

## License and credits

[MIT](LICENSE) © Vishnu Chaithanya A V

Vendored libraries, fonts and optional third-party services are covered by their own licenses — see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). In short: [pdf-lib](https://github.com/Hopding/pdf-lib) (MIT, includes `tslib` under Apache-2.0), [fontkit](https://github.com/foliojs/fontkit) (MIT), [Manrope](https://github.com/googlefonts/manrope) (SIL OFL 1.1) and optional [Cloudflare Turnstile](https://www.cloudflare.com/products/turnstile/).

<div align="center">

**Built for homeowners who want to know where every rupee goes.**

</div>
