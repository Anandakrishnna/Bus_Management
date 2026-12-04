# Manager — Bus Business Operations

A multi-bus operations, daily collection accounting, compliance, maintenance, and profitability SaaS built for bus owners, co-owners, and route managers. Designed for both **desktop (`>=1024px`)** and **mobile (`375px+`)** as an installable Progressive Web App (PWA) with live multi-device sync.

- **Live App:** https://bus-management.anandakrishnact2005.workers.dev
- **Product Spec:** [`prd.md`](./prd.md)
- **Execution Plan:** [`task.md`](./task.md)

---

## Core Capabilities & Role Model

### 1. Owner & Co-Owner Workspace (Full Access)
- **Multi-Bus Fleet Grid:** View all owned buses in one workspace with quick-glance monthly Balance, pending/overdue tax alerts, and expiring insurance badges.
- **Co-Owners & Team Management:** Add co-owners (`bus_owners`) with equal permissions or assign managers (`bus_managers`) per bus by registered email.
- **Daily Collection Sheets (`/` & `/buses/:busId/sheets`):**
  - Auto-prefills `driver_name`, `conductor_name`, and `cleaner_name` from the bus's previous sheet.
  - Numeric-keypad inputs with Enter/Next auto-advance across fixed expense fields + dynamic custom items (`daily_sheet_custom_fields`).
  - Live-computed summary (`daily_sheets_computed` Postgres view):
    - `Batha = driver_wage + conductor_wage + cleaner_wage`
    - `Expense = Batha + Diesel + Oil/Grease + Tyre + Spare Parts + Workshop + Stand Fee + Washing + Others + Sum(Custom Items)`
    - `Balance = Collection - Expense`
  - Non-blocking warnings when `Stand Fee != 55` or `Balance < 0`, plus duplicate-date protection.
- **Quarterly Tax Tracking (`/buses/:busId/tax`):** Auto-seeds Kerala quarterly due dates (**Feb 14**, **May 14**, **Aug 14**, **Nov 14**), tracks `pending` / `overdue` / `paid` status (requiring `paid_date`), and generates upcoming years idempotently.
- **Insurance Tracking (`/buses/:busId/insurance`):** Full policy history per bus, highlights the current active policy (latest `expiry_date`), and flags policies expiring within 30 days or already expired.
- **Individual Tyre Asset History (`/buses/:busId/tyres`):** Tracks physical tyres by position slot and increments retread/repair case numbers (`case_number`) cleanly into `bus_tyre_cases` without overwriting prior history.
- **Mechanical & Non-Mechanical Labor (`/buses/:busId/mechanical`):** Dedicated logs computing `total_cost = part_cost + labor_cost` alongside non-mechanical labor expenses.
- **Fleet & Per-Bus P&L Reports (`/reports`, `/buses/:busId/reports`):** Interactive Recharts visualizations (Collection vs. Expense & Balance, expense category breakdown, cross-bus profitability comparison) and CSV export.

### 2. Manager Workspace (Strictly Scoped)
- **Current-Month Daily Sheets Only:** Managers can see only their assigned buses and can **view, create, and edit daily sheets solely within the current IST calendar month** (`Asia/Kolkata`), enforced by both UI route guards and PostgreSQL RLS.
- **Blocked from Business Modules:** Managers have no access to historical months, Tax, Insurance, Tyres, Mechanical/Labor logs, Reports, or Bus Settings.

### 3. App Admin Analytics (`/admin`)
- Gated via `app_admins` table and `get_app_usage_stats()` RPC.
- Exposes aggregate SaaS usage counts only (`total_users`, `total_owners`, `total_managers`, `total_buses`, `sheets_last_7_days`, `sheets_last_30_days`, `active_users_last_30_days`) with zero access to per-bus names or financial records.

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| Frontend | React 19, TypeScript, React Router 7, Tailwind CSS v4, Lucide Icons, Recharts |
| Build & PWA | Vite 7, Web App Manifest (`manifest.webmanifest`), network-first shell Service Worker (`sw.js`) |
| Backend & Auth | Supabase (PostgreSQL 17, Row-Level Security, Email + Password + Email OTP Auth, Realtime) |
| Hosting | Cloudflare Workers Static Assets (`wrangler.jsonc`, SPA `not_found_handling`) |
| Testing & CI | Vitest, React Testing Library, Playwright E2E, ESLint, GitHub Actions |

---

## Repository Structure

```text
Bus_Saas/
├── .github/workflows/
│   └── ci.yml                       # Lint, typecheck, Vitest, build, and Playwright E2E
├── e2e/
│   └── acceptance.spec.ts           # Playwright E2E acceptance suite (AT-1 through AT-11)
├── public/
│   ├── apple-touch-icon.png         # iOS home-screen icon (180x180)
│   ├── favicon.svg                  # Vector app mark
│   ├── icon-192.png                 # PWA manifest icon (192x192)
│   ├── icon-512.png                 # PWA manifest icon (512x512, any & maskable)
│   ├── manifest.webmanifest         # Standalone PWA install metadata
│   └── sw.js                        # Network-first shell SW (bypasses cross-origin Supabase APIs)
├── src/
│   ├── components/
│   │   ├── AppShell.tsx             # Desktop sidebar + mobile header/bottom nav + bus switcher
│   │   ├── ProtectedRoute.tsx       # Auth, role (owner/manager/admin), and bus-membership guards
│   │   └── ui.tsx                   # Shared StatCard, WarningBanner, EmptyState, ConfirmModal
│   ├── contexts/
│   │   └── AuthContext.tsx          # Supabase Auth session, Email OTP, and bus role memberships
│   ├── lib/
│   │   ├── businessModules.ts       # Tax, insurance, tyre, and mechanical pure calculations
│   │   ├── format.ts                # INR currency formatting and IST date utilities
│   │   ├── reports.ts               # Fleet & per-bus P&L aggregation and CSV export helpers
│   │   ├── sheetCalculations.ts     # Daily sheet Batha / Expense / Balance & non-blocking warnings
│   │   ├── sheetsService.ts         # Sheet CRUD & custom fields with RPC + RLS table fallback
│   │   ├── supabase.ts              # Configured Supabase browser client
│   │   └── useRealtimeRefresh.ts    # Debounced Supabase Realtime + tab-visibility sync hook
│   ├── pages/
│   │   ├── AdminAnalyticsPage.tsx   # Aggregate SaaS metrics (/admin)
│   │   ├── BusDashboardPage.tsx     # Per-bus KPI summary & tax/insurance attention alerts
│   │   ├── BusGridPage.tsx          # Multi-bus landing grid
│   │   ├── BusSettingsPage.tsx      # Bus CRUD and co-owner / manager email sharing
│   │   ├── InsurancePage.tsx        # Insurance policies & 30-day expiry tracking
│   │   ├── LoginPage.tsx            # Sign in, sign up + Email OTP verification, forgot password
│   │   ├── MechanicalPage.tsx       # Mechanical works & non-mechanical labor tabs
│   │   ├── ReportsPage.tsx          # Charts, P&L summary, cross-bus comparison & CSV export
│   │   ├── ResetPasswordPage.tsx    # Password recovery completion screen
│   │   ├── SheetFormPage.tsx        # Daily collection entry/edit form with live sticky footer
│   │   ├── SheetsListPage.tsx       # Daily sheet history (IST current month scoped for managers)
│   │   ├── TaxPage.tsx              # Quarterly tax schedule & Paid status workflow
│   │   └── TyresPage.tsx            # Tyre inventory & non-destructive case history
│   ├── test/                        # Vitest unit and component integration suites (22 tests)
│   ├── types/
│   │   └── database.ts              # TypeScript domain & Supabase table interfaces
│   ├── App.tsx                      # Application routes and shell layout
│   ├── index.css                    # Tailwind CSS v4 styles
│   └── main.tsx                     # App entrypoint + production Service Worker registration
├── supabase/migrations/
│   ├── 001_initial_schema.sql       # Core tables, triggers, indexes, daily_sheets_computed view
│   ├── 002_rls_and_rpcs.sql         # RLS policies, IST current-month guards, and RPC functions
│   ├── 003_hardening.sql            # Function privilege revokes (`anon` locked out)
│   └── 004_realtime_publication.sql # Publishes all 11 workspace tables to `supabase_realtime`
├── .env.example                     # Frontend Supabase environment variable template
├── index.html                       # Document root + PWA meta tags
├── package.json                     # Scripts and pinned dependencies
├── playwright.config.ts             # Playwright Chromium configuration
├── prd.md                           # Full v2 Product Requirements Document
├── task.md                          # Phase 1–5 implementation checklist
├── vite.config.ts                   # Vite build chunking & Vitest configuration
└── wrangler.jsonc                   # Cloudflare Workers Static Assets & observability config
```

---

## Database & Security Architecture (Supabase)

- **RLS Everywhere:** Row-Level Security is enabled on all 13 `public` tables (`profiles`, `buses`, `bus_owners`, `bus_managers`, `daily_sheets`, `daily_sheet_custom_fields`, `bus_tax_records`, `bus_insurance`, `bus_tyres`, `bus_tyre_cases`, `mechanical_works`, `non_mechanical_labor`, `app_admins`).
- **Invoker-Protected View:** `daily_sheets_computed` is defined `WITH (security_invoker = true)` so Postgres always applies the caller's underlying `daily_sheets` and `daily_sheet_custom_fields` RLS policies.
- **IST Calendar Boundaries:** Manager access uses `is_current_ist_month(date)` anchored to `Asia/Kolkata` (`date_trunc('month', (now() AT TIME ZONE 'Asia/Kolkata')::date)`) to prevent UTC midnight boundary drift.
- **Hardened RPCs:** `create_bus_with_owner`, `add_bus_member`, and `get_app_usage_stats` use `SECURITY DEFINER SET search_path = public` with strict internal `auth.uid()`, ownership, or `app_admins` checks, and zero `EXECUTE` grants for `anon`.
- **Optional SQL Editor Step:** If you want server-side atomic `save_daily_sheet(...)` RPC execution in addition to the client's RLS-enforced table fallback, run [`002_rls_and_rpcs.sql`](./supabase/migrations/002_rls_and_rpcs.sql) lines 349–500 once in the Supabase SQL Editor.

---

## Local Development

### Prerequisites
- Node.js `>=20` (CI runs Node 22; Cloudflare Workers Builds runs Node 24 / npm 10)
- A Supabase project with migrations `001`–`004` applied

### Setup
1. **Install dependencies:**
   ```bash
   npm ci
   ```
2. **Configure environment variables:**
   Copy `.env.example` to `.env.local` and fill in your Supabase project credentials:
   ```bash
   cp .env.example .env.local
   ```
   ```env
   VITE_SUPABASE_URL=https://your-project-ref.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_your_key_here
   ```
3. **Start the dev server:**
   ```bash
   npm run dev
   ```

---

## Scripts & Quality Verification

| Script | Purpose |
| --- | --- |
| `npm run dev` | Start Vite local development server (`http://localhost:5173`) |
| `npm run lint` | Run ESLint across the codebase |
| `npm run typecheck` | Run strict TypeScript project build check (`tsc -b`) |
| `npm run test` | Run Vitest unit & component tests (22 tests across 8 files) |
| `npm run build` | Typecheck and build production assets into `dist/` |
| `npm run preview` | Preview the production `dist/` bundle locally |
| `npm run test:e2e` | Run Playwright E2E acceptance tests against `vite preview` |

First-time Playwright setup (if running E2E locally):
```bash
npx playwright install chromium
npm run build
npm run test:e2e
```

---

## Deployment (Cloudflare Workers Static Assets)

The repository deploys automatically from `main` to **Cloudflare Workers** via `wrangler.jsonc` (`assets.directory = "./dist"`, `not_found_handling = "single-page-application"`, and `observability.traces.enabled = true`).

### Production Checklist
1. **Cloudflare Build Variables:** Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in Worker **Settings → Build → Build variables**.
2. **Supabase Auth URLs:** Set **Site URL** to your production domain and add `https://<your-domain>/**` under **Authentication → URL Configuration → Redirect URLs**.
3. **Custom SMTP (Recommended before scaling):** Configure a custom SMTP provider (e.g., Resend, Brevo, or Postmark) under **Supabase → Authentication → Emails → SMTP Settings** to avoid built-in email rate limits during client signups.
4. **App Admin Access:** Insert an owner's `user_id` into `public.app_admins` to expose the `/admin` analytics route for that account.
