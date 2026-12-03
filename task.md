# Manager — Step-by-Step Execution Plan (`task.md`)

Based on [prd.md](./prd.md) (v2: Full Business Management App).
This plan covers end-to-end implementation from project scaffolding and Supabase security hardening through all 5 delivery phases, verification against all 12 acceptance tests, and deployment.

---

## Pre-Build Architecture & PRD Gap Notes (Address During Setup)

Before writing code, account for these technical details identified from the PRD schema and RLS sections:
1. **`daily_sheets_computed` View Security**: Create with `WITH (security_invoker = true)` so Postgres enforces `daily_sheets` and `daily_sheet_custom_fields` RLS for the logged-in user rather than bypassing RLS as view owner.
2. **Complete Bus & Membership RLS**:
   - Add `INSERT`, `UPDATE`, `DELETE` policies on `buses` (or atomic `create_bus_with_owner` RPC so creating a bus simultaneously links `bus_owners` and seeds current-year tax rows).
   - Allow `bus_managers` to `SELECT` their assigned `buses` rows.
   - Allow owners to view/add/remove co-owners and managers on buses they own via a `SECURITY DEFINER` `is_bus_owner(uuid)` helper (avoids recursive RLS on `bus_owners`) and an invite/attach RPC that resolves user email safely.
3. **Manager Access to Custom Fields**: Add RLS on `daily_sheet_custom_fields` allowing managers to `SELECT`/`INSERT`/`UPDATE`/`DELETE` custom fields belonging to current-month sheets on their assigned buses.
4. **IST Timezone for Current-Month Check**: Use `date_trunc('month', (now() AT TIME ZONE 'Asia/Kolkata')::date)` in manager RLS and `save_daily_sheet` RPC so Kerala midnight–5:30 AM IST doesn't shift into the previous UTC month.
5. **Tyre Case History Without Overwrite**: Track retread/resolve increments without overwriting prior entries (either a `bus_tyre_cases` history table linked to `bus_tyres`, or inserting a new case row grouped by tyre slot/parent ID so prior cases remain intact and viewable).
6. **Non-Overwriting Duplicate Date Protection**: `save_daily_sheet` RPC accepts an optional `sheet_id`; creating a new sheet on an existing `(bus_id, sheet_date)` returns a structured conflict error so the UI prompts to open/edit the existing sheet instead of silently overwriting.

---

## Phase 1 — Foundation (Repo, App Shell, Supabase Schema, Auth)

- [x] **1.1 Initialize Project & Tooling**
  - [x] Initialize Vite + React + TypeScript project in `c:\Users\anandakrishna\Documents\Bus_Saas`
  - [x] Install core dependencies: `@supabase/supabase-js`, `react-router-dom`, `lucide-react`, `recharts`
  - [x] Install & configure Tailwind CSS (light theme default, tabular-nums for financial figures, high-contrast CRM-minimal tokens)
  - [x] Install testing & quality tooling: `vitest`, `@testing-library/react`, `@playwright/test`, `eslint`
  - [x] Configure environment template (`.env.example` with `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`) and `.gitignore`

- [x] **1.2 Supabase Project & Database Schema (`supabase/migrations/001_initial_schema.sql`)**
  - [x] Create core tables from PRD Section 14: `buses`, `bus_owners`, `bus_managers`, `daily_sheets`, `daily_sheet_custom_fields`, `bus_tax_records`, `bus_insurance`, `bus_tyres` (+ `bus_tyre_cases` history support), `mechanical_works`, `non_mechanical_labor`, `app_admins`
  - [x] Create `profiles` table + `auth.users` trigger (stores `id`, `email`, `full_name`) to support co-owner/manager lookup and display
  - [x] Create `updated_at` trigger function and attach to `buses`, `daily_sheets`, `bus_tax_records`, `bus_insurance`, `bus_tyres`
  - [x] Create `daily_sheets_computed` view with `WITH (security_invoker = true)` computing `batha`, `expense`, and `balance`
  - [x] Add database indexes on `(bus_id, sheet_date)`, `(bus_id, due_date)`, `(bus_id, expiry_date)`, `daily_sheet_custom_fields(sheet_id)`, `daily_sheets(created_by)`

- [ ] **1.3 Row-Level Security & RPCs (`supabase/migrations/002_rls_and_rpcs.sql`)**
  - [x] Enable RLS on all tables
  - [x] Create `SECURITY DEFINER` helper `is_bus_owner(p_bus_id UUID)` and `is_bus_manager(p_bus_id UUID)` with `SET search_path = public`
  - [x] Implement Owner policies across `buses`, `bus_owners`, `bus_managers`, `daily_sheets`, `daily_sheet_custom_fields`, `bus_tax_records`, `bus_insurance`, `bus_tyres`, `bus_tyre_cases`, `mechanical_works`, `non_mechanical_labor`
  - [x] Implement Manager policies (`SELECT`/`INSERT`/`UPDATE` on `daily_sheets` and `FOR ALL` on `daily_sheet_custom_fields` for assigned buses & current IST calendar month only; `SELECT` on assigned `buses`)
  - [x] Implement self-membership `SELECT` policies on `bus_owners`, `bus_managers`, `app_admins`
  - [x] Create RPC `create_bus_with_owner(registration_number, name, route)` — inserts bus, links `auth.uid()` in `bus_owners`, and seeds Feb 14 / May 14 / Aug 14 / Nov 14 tax rows for the current year
  - [x] Create RPC `add_bus_member(p_bus_id, p_email, p_role)` — verifies caller is owner, resolves user by email, inserts into `bus_owners` or `bus_managers`
  - [ ] Create RPC `save_daily_sheet(...)` — SQL authored in `002_rls_and_rpcs.sql` (needs one-time run in Supabase SQL Editor because `DELETE FROM` requires manual confirmation)
  - [x] Create RPC `get_app_usage_stats()` — `SECURITY DEFINER` checking `app_admins` membership, returning aggregate counts only (`total_users`, `total_owners`, `total_managers`, `total_buses`, `sheets_last_7_days`, `sheets_last_30_days`, `active_users_last_30_days`)

- [ ] **1.4 Authentication & Responsive App Shell**
  - [x] Build Supabase client (`src/lib/supabase.ts`) and TypeScript database types (`src/types/database.ts`)
  - [x] Build Auth context & Login / Sign Up / Password Reset screens (`src/pages/LoginPage.tsx`, `src/pages/ResetPasswordPage.tsx`)
  - [x] Build responsive layout shell (`src/components/AppShell.tsx`):
    - [x] Desktop (≥1024px): fixed left sidebar with Bus switcher, primary nav (`Dashboard`, `Sheets`, `Tax`, `Insurance`, `Tyres`, `Mechanical`, `Reports`, plus conditional `Admin Analytics` for `app_admins`), and user/sign-out footer
    - [x] Mobile (<1024px): top header with active bus pill + bottom navigation bar + drawer for secondary modules
  - [x] Build role-aware route guards (`src/components/ProtectedRoute.tsx`: `ProtectedRoute`, `PublicOnlyRoute`, `BusAccessRoute`, `OwnerOnlyRoute`, `AdminOnlyRoute`)
  - [ ] Create shared UI primitives (`StatCard`, `WarningBanner`, `Toast/SaveConfirmation`, `EmptyState`, `ConfirmModal`) for micro-interaction consistency

---

## Phase 2 — Core: Multi-Bus Workspace & Daily Collection Sheets

- [ ] **2.1 Multi-Bus Dashboard & Bus Management**
  - [ ] Build Bus Grid / List landing page (`src/pages/BusGridPage.tsx`):
    - [ ] Card per bus showing registration number, bus name/route, current month's Balance, pending/overdue tax badge, and insurance expiring ≤30 days badge
    - [ ] Optional direct-entry shortcut if owner has exactly 1 bus (with easy switcher back to bus management)
    - [ ] Manager view: shows only assigned buses and navigates straight to current-month sheet entry
  - [ ] Build Bus CRUD & Team Sharing screen (`src/pages/BusSettingsPage.tsx` / modal):
    - [ ] Create bus (calls `create_bus_with_owner`), edit registration/name/route, delete bus (with confirmation)
    - [ ] Manage Co-owners (`bus_owners`) and Managers (`bus_managers`): add by registered email, list current members, remove access (owner-only)

- [ ] **2.2 Daily Collection Sheet Entry & History**
  - [ ] Build pure calculation & validation utility (`src/lib/sheetCalculations.ts`):
    - [ ] `batha = driver_wage + conductor_wage + cleaner_wage`
    - [ ] `expense = batha + fixed fields + sum(custom_fields)`
    - [ ] `balance = collection - expense`
    - [ ] Non-blocking warnings: `stand_fee !== 55`, `balance < 0`
  - [ ] Build Sheet Entry Form (`src/pages/SheetFormPage.tsx`):
    - [ ] Read-only Bus No / Registration header + calendar date picker (restricted to current month for Managers)
    - [ ] Auto-prefill `driver_name`, `conductor_name`, `cleaner_name` from the bus's most recent prior sheet (blank on first sheet; no Checker field)
    - [ ] Numeric keypad inputs (`inputMode="decimal"`) with Enter/Next auto-advance in exact PRD order:
      `Driver wage` → `Conductor wage` → `Cleaner wage` → `Diesel` → `Oil/Grease` → `Tyre` → `Spare Parts` → `Workshop` → `Stand Fee` (default `55`) → `Washing` → `Others` (+ optional note) → `Collection`
    - [ ] Dynamic "Add item" custom fields section (free-text label + amount, add/remove rows, summed into Expense)
    - [ ] Sticky live summary footer showing computed `Batha`, `Expense`, and `Balance` + non-blocking warning banners
    - [ ] Save via `save_daily_sheet` RPC with clear duplicate-date conflict handling ("Sheet already exists for this date — Open existing sheet")
  - [ ] Build Collection Sheets List / History (`src/pages/SheetsListPage.tsx`):
    - [ ] Owner: filter by month/date range, search, view/edit any historical sheet, delete sheet
    - [ ] Manager: strictly scoped to current calendar month sheets only (both in UI and enforced by Postgres RLS)

---

## Phase 3 — Business Modules (Owner-Only)

- [ ] **3.1 Quarterly Tax Tracking (`src/pages/TaxPage.tsx`)**
  - [ ] Build tax schedule helper (`src/lib/taxSchedule.ts`) for Kerala fixed due dates: Feb 14, May 14, Aug 14, Nov 14
  - [ ] List upcoming, overdue, and paid tax records per bus
  - [ ] Inline/modal edit to enter `amount`, mark `Paid` (requiring `paid_date`), or revert to `Pending` with optional `notes`
  - [ ] Add "Generate Next Year's Tax Dates" button (inserts next year's 4 quarterly rows idempotently via `ON CONFLICT DO NOTHING`)

- [ ] **3.2 Insurance Tracking (`src/pages/InsurancePage.tsx`)**
  - [ ] List policy history per bus sorted by `expiry_date` descending; highlight current active policy (latest `expiry_date`)
  - [ ] Add/Edit/Delete insurance policy (`policy_number`, `provider`, `start_date`, `expiry_date`, `premium_amount`)
  - [ ] Compute expiry status badge (`Active`, `Expiring in X days` when ≤30 days, `Expired`)

- [ ] **3.3 Individual Tyre Asset Tracking (`src/pages/TyresPage.tsx`)**
  - [ ] List physical tyres per bus sorted alphabetically by `position_label`
  - [ ] Add new tyre (`position_label`, `purchase_date`, `serial_number`, `case_number` defaulting to `1`, `notes`)
  - [ ] Add "Log Retread / New Case" action that increments `case_number` while preserving all prior case history rows in an expandable timeline per tyre
  - [ ] Support editing notes/serial or retiring a tyre without losing historical cases

- [ ] **3.4 Mechanical Work & Non-Mechanical Labor Logs (`src/pages/MechanicalPage.tsx`)**
  - [ ] Two clear tabs/sections within Mechanical:
    - [ ] **Mechanical Work**: date, `part_name`, `part_cost`, `labor_cost`, computed `total_cost = part_cost + labor_cost`, `notes` (CRUD + date filter + monthly total summary)
    - [ ] **Non-Mechanical Labor**: date, `description`, `cost`, `notes` (CRUD + date filter + monthly total summary)

---

## Phase 4 — Dashboard Warnings, Reports, Admin Analytics & UX Polish

- [ ] **4.1 Per-Bus Workspace Dashboard & Alerts (`src/pages/BusDashboardPage.tsx`)**
  - [ ] Top stat cards: This Month's Collection, Expense, Balance, Days Logged
  - [ ] "Needs Attention" warning panel surfacing:
    - [ ] Overdue or upcoming quarterly tax due dates
    - [ ] Insurance expiring within 30 days (or already expired)
  - [ ] Quick actions: "Enter Today's Sheet", recent 5 sheets preview

- [ ] **4.2 Per-Bus & Cross-Bus Reports (`src/pages/ReportsPage.tsx`)**
  - [ ] Date range & bus selector (single bus or all owned buses comparison)
  - [ ] Recharts visualizations:
    - [ ] Daily / Monthly Collection vs. Expense & Net Balance bar/line chart
    - [ ] Expense breakdown chart (Batha, Diesel, Mechanical/Tyre/Stand/Washing/Custom)
    - [ ] Cross-bus profitability comparison table & chart (for multi-bus owners)
    - [ ] Combined P&L summary factoring Daily Sheet Balance minus Mechanical/Labor/Tax/Insurance costs
  - [ ] Optional CSV export of monthly sheets & expense summaries

- [ ] **4.3 App Admin Analytics View (`src/pages/AdminAnalyticsPage.tsx`)**
  - [ ] Check `app_admins` membership on login to conditionally expose Admin nav item
  - [ ] Call `get_app_usage_stats()` RPC and render aggregate-only KPI cards:
    - [ ] Total registered users
    - [ ] Total owners vs. total managers
    - [ ] Total buses created
    - [ ] Sheets logged (last 7 days / last 30 days)
    - [ ] Active users (last 30 days)
  - [ ] Ensure zero per-bus names or financial figures are queried or rendered

- [ ] **4.4 Micro-Interaction & Responsive QA Pass**
  - [ ] Audit every module for consistent save-confirmation toasts, warning banners, loading skeletons, and empty states
  - [ ] Test mobile viewport (375px–430px) for numeric keypad usability, bottom nav clearance, and table/card stacking
  - [ ] Test desktop viewport (≥1024px) for sidebar navigation and data density
  - [ ] Verify live multi-device sync (edits on phone browser appear on laptop browser refresh/realtime subscription)

---

## Phase 5 — Testing, Security Audit & Deployment

- [ ] **5.1 Unit Tests (Vitest)**
  - [ ] `sheetCalculations.test.ts`: Batha, Expense (with & without custom fields), Balance, Stand Fee ≠ 55 warning, negative Balance warning
  - [ ] `taxSchedule.test.ts`: generation of Feb 14 / May 14 / Aug 14 / Nov 14 records, overdue/upcoming status
  - [ ] `insurance.test.ts`: latest expiry selection, ≤30 days warning boundary
  - [ ] `mechanical.test.ts`: `part_cost + labor_cost` total calculation

- [ ] **5.2 End-to-End Tests (Playwright — Covering All 12 PRD Acceptance Tests)**
  - [ ] AT-1: Multi-bus owner (3 buses) sees bus grid; selecting a bus scopes all views
  - [ ] AT-2: Second co-owner added to `bus_owners` sees identical full data across all modules
  - [ ] AT-3: Manager can create/edit current-month sheets only; cannot view prior months or access Tax/Insurance/Tyres/Mechanical
  - [ ] AT-4: Custom fields on daily sheet accurately update Expense & Balance
  - [ ] AT-5: Newly created bus automatically has current-year quarterly tax records (Feb 14, May 14, Aug 14, Nov 14)
  - [ ] AT-6: Marking tax record Paid requires `paid_date` and updates status
  - [ ] AT-7: Insurance expiring within 30 days triggers bus dashboard warning
  - [ ] AT-8: Incrementing tyre case number preserves prior case history
  - [ ] AT-9: Mechanical work record computes `part_cost + labor_cost`
  - [ ] AT-10: `app_admins` user retrieves aggregate stats; non-admin RPC call is rejected
  - [ ] AT-11: Same account on two browser contexts/viewports reflects identical live Supabase state
  - [ ] AT-12: `npm run build`, `npm run test` (Vitest), and `npx playwright test` all pass cleanly

- [ ] **5.3 Security Review & CI/CD Deployment**
  - [ ] Verify RLS enabled on 100% of tables and `security_invoker = true` on `daily_sheets_computed`
  - [ ] Verify negative RLS checks (manager cannot `SELECT`/`INSERT` prior-month sheets or business modules via direct Supabase REST API calls; non-admin cannot call `get_app_usage_stats`)
  - [ ] Set up GitHub Actions workflow (`.github/workflows/ci.yml`): lint, typecheck, Vitest, build, Playwright
  - [ ] Configure deployment to Vercel or GitHub Pages with production Supabase env vars and Auth redirect URLs
