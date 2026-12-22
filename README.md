# HomeBuild Ledger

**A mobile-first construction finance tracker for homeowners building a house — or several.**

HomeBuild Ledger keeps each project’s budget, funding sources, loans, expenses, bills, upcoming dues and reports in one calm workspace. Built for real site life: log a cement bill from your phone, split a contractor payment, track a loan tranche and hand your co-borrower a one-page PDF — all from a static web app with no build step.

It runs in two builds, decided by one file (`config.js`):

- **Local-only build (this repository, blank `config.js`)** — opens straight into a workspace stored entirely in your browser. No account, no sign-in, no Supabase project and no network calls; the full ledger works offline.
- **Cloud build (filled `config.js`)** — visitors sign in with Supabase, and projects, bills and payments sync across devices with live updates. The sign-in screen keeps a **Use locally on this device** option for anyone who prefers not to create an account.

It is a dependency-free single-page app (vanilla HTML, CSS and JavaScript). There is no custom application server: `server.js` only serves the static files.

**Stack:** Vanilla JS · IndexedDB (local mode) · Supabase Auth, Postgres, Storage & Realtime (cloud mode) · PWA · pdf-lib + fontkit

## Highlights

- **Works with zero setup** — with the shipped blank `config.js` there is no sign-in and no backend to configure. Projects, bills and payments are saved in the browser’s IndexedDB and work offline.
- **Cloud sync when you want it** — fill `config.js` with a Supabase project URL and publishable key to turn on accounts, cross-device sync, private bill storage and live updates.
- **Multi-project ledger** — every project has its own budget, stage split, funding, expenses, dues, payments and budget revisions, and starts at exactly zero.
- **Funding and loan maths** — sanctioned vs received, funding mix, loan tenure and a month-by-month amortisation schedule with a prepayment calculator.
- **Bills without a server** — bill photos are compressed in the browser and stored in IndexedDB (local mode) or a private Supabase Storage bucket (cloud mode); PDFs are kept as-is.
- **One-page A4 PDF, built client-side** — pdf-lib + fontkit with subsetted Manrope fonts, plus a native share-sheet path on mobile.
- **Partial payments, vendor credit and a vendor ledger** — credit bills stay on credit until fully settled; every instalment is recorded in `due_payments`.
- **Recurring dues and budget revisions** — monthly dues roll forward on settlement; budget changes require a reason and are kept in an audit trail.
- **Live in every tab** — Supabase Realtime plus `BroadcastChannel`, a 15-second polling fallback and stale-response guards.
- **Installable and offline-first** — service-worker app shell, dark mode, splash/replay animations and in-app reminders.
- **Secure by default** — row-level security on every table, a private Storage bucket, and a client bundle that only ever holds the public publishable key.

## Screenshots

Fictional demo data from the responsive desktop and mobile layouts.

![HomeBuild Ledger overview](docs/screenshots/overview.png)

| Reports | Funding & loans |
| --- | --- |
| ![Reports screen](docs/screenshots/reports.png) | ![Funding and loans screen](docs/screenshots/funding.png) |
| **Dues & reminders** | **Dark mode** |
| ![Dues and reminders](docs/screenshots/dues.png) | ![Dark mode overview](docs/screenshots/dark-overview.png) |

<p align="center">
  <img src="docs/screenshots/mobile-overview.png" width="320" alt="HomeBuild Ledger on a phone">
</p>

## Tech stack

| Layer | Choice |
| --- | --- |
| UI | Hand-written HTML, CSS and vanilla JavaScript — no framework, no bundler |
| Backend | None in local mode (IndexedDB in the browser); Supabase Auth, Postgres (PostgREST), Storage and Realtime in cloud mode |
| Security | Row-level security on every table, a private Storage bucket and per-user folder policies |
| PDF | pdf-lib + fontkit with vendored Manrope TTFs, subsetted at export |
| PWA | Web App Manifest + service worker with network-first caching and an offline shell fallback |
| CAPTCHA (optional) | Cloudflare Turnstile, enabled with one public site key in `config.js` |
| Dev server | Node.js `http` static server, zero dependencies |

## Run locally

Requires Node.js 18 or newer.

```bash
cd homebuild-ledger
npm start
# → http://localhost:4173
```

Use a different port with `PORT=8080 npm start`. Open the app over `http://` or `https://` — the service worker and notification permission APIs do not work from `file://`.

`config.js` ships **blank**, so the app opens straight into a **local-only workspace**: no sign-in, no setup screen and no Supabase connection. Everything works immediately and is saved in this browser’s IndexedDB (`homebuild-ledger-local`) — projects, funding and loans, expenses, bills (compressed photos and PDFs), dues, partial payments, recurring dues, vendor ledger, budget revisions, reports, CSV/PDF exports, dark mode and reminders.

Local-mode notes:

- **Stays on this device.** Data lives in this browser profile only. It survives reloads, closing the browser and working offline, but it is not synced to other devices and other browsers cannot see it.
- **Clearing site data deletes it.** Clearing this site’s data (or using a private window that wipes storage on close) removes the local ledger permanently. CSV/PDF exports are the backup. The app quietly asks the browser to keep its storage persistent when possible.
- **Offline.** After the first load the service worker serves the app shell, and local mode reads and writes IndexedDB with no network at all.
- **Multiple tabs** stay in step through `BroadcastChannel` and refresh when a tab regains focus; the profile menu shows **Saved on this device**.
- **Several projects** work as in cloud mode, with unique names per local workspace and per-project **Reset project data** (there is no account or cloud row to delete).

To try the cloud build locally, fill `config.js` (next section) and reload — the app then shows the Supabase sign-in screen, with **Use locally on this device** still available underneath.

## Connect Supabase (cloud build — one-time setup)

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
- **Confirm email on:** Supabase emails a confirmation link. The app asks for the link to return to `<app base URL>?confirmed=1`, so add your app URL under **Authentication → URL Configuration → Redirect URLs** — for example `http://localhost:4173/**` for local development and `https://your-domain.example/**` for production (also set **Site URL** to your app URL).

With confirmation on, a link that returns to the app opens a dedicated blank-style confirmation page instead of the login form:

- Valid link → **“Email confirmed”** with the instruction **“Close this tab and go back to the app.”** — there is no button on this page. The session is stored, so any app tab still on the sign-in screen opens the workspace automatically, and reopening the app goes straight in.
- Expired or invalid link → **“Link expired”** with the instruction to close the tab and go back to the app to sign in.
- Confirmation parameters are removed from the address bar afterwards.
- Trying to sign in before confirming shows a pending-confirmation notice.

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

There is no in-app setup form: `config.js` is the switch. Left blank, the build is local-only; filled in, it turns on accounts and cloud sync. For the website build, fill `config.js` only in the copy you deploy — keep the public repository blank (see [Publish the app](#publish-the-app)).

### 4. Optional: require CAPTCHA (Cloudflare Turnstile)

Supabase can require a CAPTCHA token on signup and password sign-in. The app has built-in Turnstile support that activates only when `captchaSiteKey` is set:

1. In the [Cloudflare dashboard](https://dash.cloudflare.com/) open **Turnstile → Add widget**, add your local and deployed origins, and copy the **site key**.
2. Put the site key in `config.js` as `captchaSiteKey`. This key is public.
3. In Supabase **Authentication → Attack Protection → CAPTCHA**, enable CAPTCHA protection, choose **Turnstile** and paste the **secret key** there. The secret key never goes in this repository.
4. Keep **Confirm email** on under **Authentication → Providers → Email**.

The sign-in / create-account form renders the Turnstile widget, blocks submission until it is solved, sends `gotrue_meta_security.captcha_token` with `/auth/v1/signup` and password grant requests, and resets the widget after every attempt (including expired tokens and failed logins). With `captchaSiteKey` blank, no third-party CAPTCHA script is loaded and the form works as before.

### 5. Start the app

```bash
npm start   # http://localhost:4173
```

With `config.js` filled, the app opens on the sign-in screen (with **Use locally on this device** underneath). Notifications require a secure context (`https://` or `http://localhost`) and permission from the user.

## Publish the app

The app is a static SPA with relative paths, so any static host serves it as-is — no build step and no `server.js`. The same code is published as two builds, distinguished only by `config.js`:

| Build | Where | `config.js` | What visitors get |
| --- | --- | --- | --- |
| **Open-source / local build** | Public GitHub repo and, optionally, GitHub Pages | Blank | Opens directly into a local-only workspace. No sign-in, no backend, no Supabase requests. |
| **Website build** | Your own hosting (for example a separate branch, folder or static host) | Filled with your Supabase URL, publishable key and optional Turnstile site key | Supabase sign-in and cloud sync, plus **Use locally on this device** as a fallback. |

### 1. Publish the open-source repository (local-only build)

1. Push this repository to a public GitHub repo with `config.js` left blank. The public code is immediately a working, self-contained app.
2. Optionally enable **Settings → Pages → Deploy from a branch → `main` / `(root)`** to host the local-only build at `https://<user>.github.io/<repo>/`. Visitors use the full ledger in their browser with no setup and nothing sent to a backend.

### 2. Publish the Supabase website build

1. Create a Supabase project and run `supabase/schema.sql` there (see above). Use a dedicated project for the public website rather than mixing it with unrelated data.
2. In **Authentication → URL Configuration**, set **Site URL** to your website URL and add your website origin (plus `http://localhost:4173/**` while developing) to **Redirect URLs**.
3. Fill `config.js` **only in the copy you deploy** — for example on a deployment branch, in a separate private copy, or through your host’s build step — with that project’s URL, publishable key and optional Turnstile site key. Keep `config.js` blank on the public repository’s default branch.
4. Deploy that copy to any static host (GitHub Pages from the deployment branch, Netlify, Cloudflare Pages, etc.).
5. Open the deployed site, create an account, confirm the email (or sign in directly if confirmation is off) and add fictional data if you want a showcase project.
6. In the Supabase project, keep email confirmation and CAPTCHA on, consider disabling open sign-ups or adding rate limits once your own account exists, and set usage alerts. Visitors can create accounts and edit their own data; row-level security keeps each account isolated.

### Checklist before making the repository public

- [ ] `config.js` in the public repository is blank (no URL, key or site key).
- [ ] No `service_role` / `sb_secret_…` key exists anywhere in the working tree or Git history.
- [ ] If you publish the website build, `supabase/schema.sql` has been run there; RLS is enabled on all six tables and the `bills` bucket is private.
- [ ] Auth **Site URL** and **Redirect URLs** list only your real origins.
- [ ] Screenshots and seed data are fictional.
- [ ] Internal notes, `.DS_Store`, logs and local environment files are not committed.

## What’s inside

| Screen | What it does |
| --- | --- |
| **Overview** | Budget vs actual with remaining balance, project health, liquid cash (partial payments on credit bills count as cash out), net cash after open dues, loan disbursed / pending disbursement, unpaid dues, due in the next 7 days, stage-wise spend bars, next-30-days payments, recent expenses and a funding snapshot. Spending that pushes a stage past 80% or 100% of its stage budget raises a one-time alert. |
| **Expenses** | Search and filter every expense by category, stage and free text. Shows this month’s spend, what is on vendor credit and the top category. Click any row for its detail sheet with bill preview, download, **Edit** and **Delete** (with Undo). |
| **Dues & reminders** | One timeline for loan EMIs, contractor milestones, supplier bills and vendor-credit dues, grouped into Overdue / Today / This week / Later. Filter by type (including **On credit**). Pay in full or in part, delete with Undo, see recently paid dues with their payment history, and open the **vendor ledger** (billed, paid and outstanding per vendor). |
| **Funding & loans** | Sanctioned vs received, pending disbursement, own funds, funding-mix bar and a card per source with progress, dates, next reminder, tenure and edit / remove actions. Loans also get a month-by-month **amortisation schedule** with an optional prepayment calculator. |
| **Reports** | Project to date / Last 30 days / This month filters, total spend, average ticket, budget utilised, category donut, stage-wise budget vs actual, 6-month spend trend, **budget revision history**, CSV export and a directly downloaded one-page A4 PDF (or shared straight from the device share sheet). |

## Accounts and projects

- **Local workspace (no account).** With a blank `config.js` the app skips sign-in entirely and opens a workspace labelled **Local workspace · Saved on this device**. On a cloud build, **Use locally on this device** under the sign-in form opens the same workspace; the choice is remembered in this browser (`homebuild-ledger-local-mode`) so later visits open local mode directly. The profile menu then shows **Connect Supabase** instead of **Sign out** — it returns to the sign-in screen and leaves the local data untouched in IndexedDB, ready for the next time local mode is opened.
- **One account, many projects.** On a cloud build, sign up with full name, email and password (minimum 6 characters), then sign in with email and password. The first sign-in without a project opens the project form.
- **No seeded data.** Every new project starts empty: zero spending, dues, funding and totals. The budget is whatever you enter (or zero). Only the active project’s figures are shown.
- **Unique names per user.** Project names are trimmed and compared case-insensitively, so one user cannot create two projects with the same name; different users can use the same name. Both the cloud database and local storage enforce this, and the form shows a clear message.
- **Projects sheet** (click the project card at the top of the sidebar):
  - Switch the active project (remembered per user in this browser).
  - **Add project** — name, location, area (sq ft) and budget.
  - **Stage budget split** — entering an estimated budget reveals sliders (with synced % inputs and a ₹ amount preview per stage) for Foundation, Structure, Electrical & plumbing, Flooring, Interiors and Contingency. The split must total 100% and is prefilled with the typical shares (14% / 31% / 10% / 12% / 28% / 5%), which can be reset with one tap. Stage-wise spend on Overview and Reports uses this split; with no budget, every stage budget is 0.
  - **Edit project** — pencil button opens the same form prefilled, with **Save changes**. If you change the budget, a **Reason for budget change** field appears and becomes required (200 characters max). Saving stores a revision (previous budget, new budget, reason and timestamp) that appears in the budget history card on Reports.
  - **Stage budget alerts** — while a project has an estimated budget, crossing 80% (heads-up) or 100% (over) of a stage’s budget raises an in-app toast and a system notification once per project and stage. Fired thresholds are remembered in this browser and reset when the budget or stage split changes or the project is reset.
  - **Reset project data** — opens an in-app confirmation, then permanently deletes the project’s expenses, dues, funding sources, payment records, budget revisions and bill files and sets its budget to 0. Other projects are untouched.

## Funding and loans

Every source belongs to one of six types. The form adapts to the type, and hidden loan-only fields are cleared so they are never saved on own-funds sources.

| Type | Treated as | Fields | Dues behaviour |
| --- | --- | --- | --- |
| **Home loan**, **Top-up loan**, **Gold loan**, **Other** | Loan / interest-bearing funding | Interest rate, sanctioned / target, received so far, approval date, first received date, next due date, next payment amount, loan tenure in months (optional, 1–600), note | Entering both a next due date and amount creates a recurring reminder in Dues (`<name> — loan payment`). Paying that reminder advances the source’s next due date by one month and creates the next reminder. |
| **Family support** | Own funds, interest-free | Amount received, received date, note | No interest rate, sanctioned amount, approval date, tenure, due-date fields or reminder. |
| **Personal savings** | Own funds, interest-free | Amount saved / added, first saved on, note | No loan-only fields (including tenure) and no reminder. |

- **Auto reminders:** only loan-type sources create Dues reminders. Adding a reminder is optional — supply both the due date and the amount to create one.
- **Editing:** the pencil button on a funding card opens **Edit funding** prefilled with **Save changes**.
  - Changing the name, rate, amounts or dates updates the source and keeps its open reminder in sync (title, amount and due date).
  - Switching from a loan type to Family support or Personal savings clears the loan-only values and removes the open reminder.
  - Switching to a loan type with a due date and amount creates the reminder if none exists.
- **Removing:** the trash button opens a custom confirmation. Removing a source also deletes its open reminder; settled reminders stay in history as standalone paid dues.
- **Cards:** loans show sanctioned vs received progress (Disbursed), approved / received / interest / next due dates, reminder text, loan tenure and an **Amortisation schedule** button. Family support and savings show a compact own-funds layout (Received on or Saved on, source, progress) without loan metadata.
- **Amortisation schedule:** when a loan has a tenure and a sanctioned (or received) amount, the schedule computes the EMI from the interest rate and shows every instalment's opening balance, payment, principal, interest and closing balance with dates. Enter an optional **prepayment** to see the loan cleared earlier at the same EMI, with the interest saved and months shaved off; principal is the sanctioned amount when set, otherwise the amount received.

## Expenses, bills and vendor credit

- **Adding an expense:** amount, description, purchase date, vendor, category, stage, payment mode (UPI / Bank transfer / Cash / Card) and an optional bill. Categories are Materials, Labour, Contractor, Approvals, Loan EMI and Other. Stages are Foundation, Structure, Electrical & plumbing, Flooring, Interiors, Contingency and Finance / loan.
- **Bought on vendor credit:** turn on **Bought on vendor credit** to disable the payment-mode controls. The purchase is saved as **On credit** with no payment mode, and a linked supplier / credit reminder is added to Dues. The optional credit due date defaults to the purchase date plus 15 days and must not be earlier than the purchase date.
- **Paying a credit bill:** from Dues, choose **Mark paid**, pick the payment date, amount and mode, and confirm. The amount defaults to the full remaining balance — enter less to record a partial payment.
  - A partial payment on a credit-linked due stays in **On credit** status (no payment mode yet), adds a payment record and reduces the remaining balance; it counts as cash paid out while the bill is still unbilled/credit. The linked expense is converted to paid (never duplicated) only when the due is fully settled, using the mode chosen for that final payment.
  - Every payment, full or partial, is stored in `due_payments` so the remaining balance, history card and vendor ledger stay accurate across devices.
- **Deleting and Undo:** deleting an expense or an open due asks for confirmation in an in-app dialog. Deleting an expense unlinks any credit reminder (the reminder stays as a standalone due); deleting a due also removes its payment records. The toast then offers **Undo** for about 9 seconds, which restores the deleted rows with their original ids. After 9 seconds, or once you switch project or reload, the delete is final.
- **Editing an expense:** open an expense row and press **Edit**. The form is prefilled with **Save changes** and adds bill controls:
  - Replace the bill with a new file, or tick **Remove attached bill**.
  - Switch paid → credit (creates a linked reminder; optional due date defaults as above) or credit → paid (records the chosen mode, paid date and removes the open reminder).
  - The previous bill object is deleted from storage only after the update succeeds and the new bill is uploaded; if an upload fails, the previous bill is kept and a warning toast explains what happened.
- **Bills and storage:** attached files are stored in IndexedDB (`local/<project_id>/<expense_id>/<timestamp>-<name>`) in local mode, or uploaded to the private `bills` bucket at `<user_id>/<project_id>/<expense_id>/<timestamp>-<name>` in cloud mode.
  - Photos and screenshots are compressed in the browser to high-quality JPEG with a maximum long edge of roughly 2200px (progressively lighter fallbacks for large files) on a white backing, so transparent images stay readable in dark mode. An image the browser cannot decode (for example some HEIC files on desktop) falls back to storing the original when it is 8 MB or smaller.
  - PDFs are kept unchanged and must be 15 MB or smaller; source images up to 25 MB are accepted.
  - The detail sheet shows an image preview or embedded PDF and offers **Download**. Cloud files are fetched through short-lived signed URLs; local files are read from IndexedDB through temporary `blob:` URLs. Replacing a bill, removing it while editing, or resetting the project deletes the stored file in both modes. A deleted expense keeps its bill file so **Undo** still shows the preview.
- **Expense list:** search by item, vendor or note; filter by category and stage. Summary tiles show this month’s spend, total on vendor credit and the top category.

## Dues and reminders

- **Add due:** title, amount, due date, type (Contractor, Supplier, Loan EMI, Other), stage, vendor / payee (optional), note and **Repeat monthly**. Adding a due with a date today or tomorrow does not alert the person who just entered it.
- **Timeline:** open dues are grouped into Overdue, Today, This week and Later, with group totals and filters (All, Loan EMI, Contractor, Supplier, On credit). Linked items carry an **On vendor credit** or **Funding reminder** tag; monthly repeating dues show **Monthly**. Partially paid dues display the remaining balance plus how much has already been paid.
- **Mark paid (full or partial):** records the payment date, amount paying, mode and an optional note.
  - A standalone due stays open after a partial payment and logs a paid expense for that instalment. Full settlement marks the due paid and logs the final instalment as a paid expense in the matching category and stage (the sum of instalments equals the due amount).
  - A credit-linked due converts its existing expense to paid only on full settlement (see above).
  - A funding-linked due is settled and, when its source still has a due date and amount, advances that source by one month and schedules the next reminder.
  - A monthly due without a funding source spawns next month’s open due when fully settled, sharing the same `series_id` and recurrence so repeats continue month after month. Duplicate series/date pairs are skipped, and partial payments never spawn the next month early.
- **History and vendor ledger:** settled dues appear in a **Recently paid** card with the date, mode and every recorded payment. The **Vendor ledger** card derives billed, paid and outstanding balances per vendor from expenses, open standalone dues and payments — open a vendor row for its full history sheet.
- **Edit:**
  - A standalone due opens **Edit due** prefilled with **Save changes** (including vendor, note and monthly repeat).
  - A funding reminder opens **Edit funding** for its source.
  - A vendor-credit reminder opens **Edit expense** for its linked purchase.
  - Editing through the source keeps the reminder and source in sync.

## Live sync, reminders and notifications

In **local mode** there is no server to sync with: open tabs stay current through `BroadcastChannel` and refresh on focus, and the profile menu shows **Saved on this device**. In the **cloud build**, open sessions stay current through three layers:

1. **Supabase Realtime** — a WebSocket subscription to `postgres_changes` (`*`) on `projects`, `expenses`, `dues`, `funds`, `due_payments` and `budget_revisions`, authenticated with the user’s session token and filtered by row-level security. The connection sends heartbeats, rejoins after token refresh and reconnects with backoff if dropped.
2. **BroadcastChannel** — instant refresh between tabs of the same app in the same browser.
3. **Polling and catch-up** — a 15-second refresh timer plus refresh on focus, tab visibility change or network reconnect. This is the fallback where WebSockets are unavailable.

The profile menu shows the current mode: **Saved on this device** (local mode), **Live sync connected**, **Auto-sync on** (polling fallback) or **Offline — retrying sync**. Remote changes are diffed against the local snapshot and announced with a toast such as `Synced · New expense: …`; changes made in the current tab use their own save toasts. In-flight refreshes wait for local mutations and ignore stale responses so a slow request cannot overwrite newer data.

### Notifications and payment reminders

Open the profile menu and choose **Enable notifications**. The button reflects browser state: **Enable notifications**, **Notifications on**, **Notifications blocked** or **Notifications unavailable**.

While an app tab is open:

- **Payment reminders** — open dues that are overdue, due today or due tomorrow are checked at startup, after each sync and once a minute. One combined in-app toast appears (`Payment reminder · Due today: …`), and if notification permission is granted, a system notification is shown with tag `homebuild-ledger-due-reminders`.
- **No repeats** — each due is remembered per user, project and due date for the current day in `localStorage` (`homebuild-ledger-notified:<userId>`), so later syncs on the same day do not alert again. Dues added or altered from the current tab are marked seen automatically.
- **Sync and welcome notifications** — enabling notifications sends a welcome notification. Remote changes can also send a system notification tagged `homebuild-ledger-sync`, alongside the in-app toast.
- **Click behaviour** — clicking a payment reminder focuses an open app window (or opens the app) and routes to `#dues`; other notifications focus the app. The `notificationclick` handler lives in `sw.js`.

**Limitation:** everything runs client-side, with no push server. Reminders and sync notifications therefore only arrive while the app is open in a tab or installed window. Background notifications when the app is closed require a push backend (for example, a Supabase Edge Function with Web Push / VAPID).

## Editing and confirmations

- Records that can change have an explicit edit button: projects (in the projects sheet), funding cards, expense detail rows and standalone dues. Linked reminders route to the form that owns them.
- Every edit dialog is prefilled and its submit button reads **Save changes**; add dialogs keep their own labels.
- Destructive actions — reset project data, remove a funding source, delete an expense and delete a due — use an in-app confirmation dialog with a contextual title, explanation and action labels — never the browser’s native `confirm`, `alert` or `prompt`. Removing an attached bill is an explicit **Remove attached bill** checkbox inside the expense edit form.
- Delete expense and delete due toasts offer **Undo** for roughly 9 seconds to restore the row (and a deleted due’s payments) with the same ids.
- Forms validate inline, keep the dialog open on errors and clear error states as you type.

## Reports, CSV and print

- **Date range:** Project to date, Last 30 days or This month.
- **Charts and metrics:** total spend, average ticket, budget utilised, category donut, stage-wise budget vs actual (per-stage budgets from the project's own stage split, or the typical defaults) and a 6-month spend trend.
- **Budget history:** the **Budget revisions** card compares the project’s original budget with its current budget and lists every revision in reverse order with the previous → new amount, reason, change and date.
- **Export CSV:** downloads expenses in the selected range sorted by date with columns Date, Description, Vendor, Category, Stage, Payment mode, Amount (INR), Status (Paid / On credit) and Bill. Files include a UTF-8 BOM so rupee symbols and Indian formatting open cleanly in Excel or Google Sheets.
- **Download PDF:** renders the same one-page A4 summary (brand masthead, project name/location, “Prepared” date, summary band, spend-mix donut, stage table and trend chart) into a real PDF file in the browser with pdf-lib and downloads it directly as `homebuild-ledger-report-<range>-<date>.pdf` — no print dialog. Manrope is embedded (subsetted) from `assets/fonts/` so ₹ renders correctly, and the PDF always uses the light palette, even in dark mode. The browser print stylesheet still exists, so Ctrl+P prints the same layout if you ever need a paper copy.
- **Share PDF:** builds the same PDF file and hands it to the device share sheet (`navigator.share` with files) so it can go straight to mail, chat or a co-borrower. Where file sharing is not supported (most desktop browsers), it downloads the same PDF and says so in the toast.

## Dark mode, splash and replay animations

- **Dark mode:** profile menu → **Dark mode**. The palette keeps the warm green identity on a deep green-black canvas across every screen, chart, dialog, bottom sheet and toast. It is saved in `localStorage` under `homebuild-ledger-theme`, applied before first paint by a tiny inline script, and otherwise follows the system `prefers-color-scheme`.
- **Splash:** a brand loading screen appears when the app opens and when the logo / **HomeBuild Ledger** wordmark is clicked. It shows the logo, name, slogan and an animated slider, then fades into the workspace.
- **Replay animations:** opening or navigating to a screen (including browser Back/Forward and report range changes) replays headline counters, progress bars, the trend chart and the category donut from zero. `prefers-reduced-motion` skips animations to final values, and printing finalizes every value first.

## PWA and offline behaviour

`manifest.webmanifest` describes the standalone app, icons and shortcuts (Add expense, Dues). `sw.js` precaches the app shell (`index.html`, `styles.css`, `config.js`, `app.js`, manifest and icon) on install and fetches same-origin GET requests network-first, caching successful responses and falling back to the cached shell when offline. The app therefore opens offline. In **local mode the whole ledger works offline** — reading, adding and editing entries, bills, reports and exports all use IndexedDB. In the **cloud build**, sign-in, data changes and bills require a connection to Supabase. When `CACHE_NAME` changes, open windows running the previous shell are reloaded once automatically so stale cached pages are replaced immediately. **Install app** in the profile menu uses the browser’s install prompt when available, or explains how to add the app to your home screen.

## Security and data model

- **Tables:** `projects`, `funds`, `expenses`, `dues`, `due_payments` and `budget_revisions`; `funds`, `expenses`, `dues`, `due_payments` and `budget_revisions` are scoped to the signed-in user and active project, with `due_payments` cascading when their due is deleted.
- **Constraints:** project names are unique per user (case-insensitive, trimmed); credit expenses must have no payment mode and paid expenses must have one; amounts must be positive; loan tenure is 0–600 months (0 meaning unset); due recurrence is `none` or `monthly`; payment amounts must be positive; budget revision reasons are required and 200 characters max; a trigger rejects a due that links to an expense or funding source from another project or user.
- **Row-level security:** all six tables require `auth.uid() = user_id` plus ownership of the referenced project for reads and writes. Realtime honours the same policies.
- **Storage:** the `bills` bucket is private with select/insert/update/delete policies restricted to objects under the signed-in user’s own top-level folder. Files are read through short-lived signed URLs.
- **Public repository and client key:** `config.js` ships blank, so the repository contains no Supabase credentials and the app runs local-only. When you fill `config.js` for the website build, only the publishable / anon key is placed in the browser; that key is designed to be public, and row-level security is the boundary that keeps each account’s ledger private. Never put a `service_role` / `sb_secret_…` key in the client or repository.
- **Local mode isolation:** with a blank config the app never contacts Supabase — no auth calls, no REST calls, no Realtime socket and no CAPTCHA script. Local data is limited to this browser’s IndexedDB for this origin and is scoped to a fixed local workspace id (`local-device`); it is not encrypted at rest beyond the browser’s own storage protections.
- **CAPTCHA (optional):** when `captchaSiteKey` is set, the auth form loads Cloudflare Turnstile, shows the widget, blocks submission until solved and sends the token with signup and password sign-in. The secret key stays in Supabase. With the site key blank, no third-party CAPTCHA script is loaded.
- **Public website checklist:** point the published cloud build at a dedicated Supabase project, keep email confirmation and CAPTCHA on, monitor usage and remember every visitor only sees their own account’s data. See [Publish the app](#publish-the-app).
- **Session handling:** the user’s JWT authorizes requests and refreshes shortly before expiry; a failed refresh signs the user out cleanly and stops sync. Local mode uses an in-memory pseudo-session (`local-device`) that is never stored in `localStorage` and is dropped when you switch to **Connect Supabase**.
- **Rendering:** all user-entered text is HTML-escaped before templating; CSV fields are escaped and quoted. The static server accepts only `GET`/`HEAD`, confines requests to files inside the project folder and sends basic security headers.
- **Browser storage:** `homebuild-ledger-session` (Supabase session, cloud mode only), `homebuild-ledger-project` (last active project per user / local device), `homebuild-ledger-theme`, `homebuild-ledger-notified:<userId>` (daily reminder de-duplication), `homebuild-ledger-stage-alerts:<userId>:<projectId>` (fired 80% / 100% stage thresholds, keyed to the budget and stage split) and `homebuild-ledger-local-mode` (`'1'` when this browser chose local mode on a cloud build). Local-mode ledger rows and bill files live in IndexedDB database `homebuild-ledger-local` (stores `projects`, `funds`, `expenses`, `dues`, `due_payments`, `budget_revisions` and `bills` with a `blob` per file); if IndexedDB is blocked the app falls back to in-memory storage for that session and warns that data will not persist. The old v1 key `homebuild-ledger-v1` is removed on startup.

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

## Checks

```bash
npm run check   # syntax-checks app.js, sw.js and server.js with node --check
```

The same check runs in GitHub Actions on every push to `main` and on pull requests (`.github/workflows/check.yml`).

A quick manual smoke test:

**Local-only build (blank `config.js`)**

1. Load the app and confirm it opens straight into the workspace with **Local workspace / Saved on this device** — no sign-in screen. Create a project and confirm every figure starts at zero.
2. Add a savings source, a loan with a next due date and amount, a paid expense with a bill photo and a PDF, and a credit expense.
3. Edit a record from its edit button; pay a due partially and then in full; pay a credit bill in two instalments; add a monthly due and settle it to see next month appear; open a loan’s amortisation schedule.
4. Delete an expense and a due, then press **Undo** on the toast; change the project budget and check the revision on Reports.
5. Reload the page and confirm everything — including bill previews — is still there; open DevTools → Network and confirm no Supabase requests; go offline and add another expense.
6. Open the app in a second tab and watch a change made in one tab appear in the other with a `Synced · …` toast. Export CSV and PDF. Reset a project and confirm its data and bills are cleared.

**Cloud build (filled `config.js`)**

1. Confirm the sign-in screen appears with **Use locally on this device** underneath. Create an account and confirm the email (or sign in directly if confirmation is off).
2. Repeat steps 1–5 of the local test for a cloud account; open a second tab and watch live sync; use **Connect Supabase** from a local workspace to return to sign-in without losing local data.

## License

[MIT](LICENSE) © Vishnu Chaithanya A V

Vendored libraries, fonts and optional third-party services are covered by their own licenses — see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
