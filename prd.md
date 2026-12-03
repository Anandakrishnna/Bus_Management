# Manager — Product Requirements Document (v2: Full Business Management App)

## 1. What this is

Manager is a responsive web app (works identically on phone browser and laptop browser, same account, same live data — no separate native app, no local-only data) for Kerala private bus owners to run the business side of owning one or more buses: daily collection sheet entry, tax, insurance, tyre records, mechanical/labor cost tracking, and multi-bus reporting. Multiple real owners can share a bus; a restricted Manager role can be delegated day-to-day sheet entry.

This replaces the earlier OCR-based single-bus MVP entirely — this is a new build, new repo, manual entry from day one.

## 2. Users and roles

- **Owner.** Can own multiple buses. Can view and edit everything for any bus they own — collection sheets (all history), tax, insurance, tyres, mechanical records. Multiple owners can be attached to the same bus and all see the same full data.
- **Manager.** Attached to a specific bus on an owner's behalf. Can enter/edit daily collection sheets, but **only for the current calendar month** — cannot view older sheets, and does not have access to tax, insurance, tyre, or mechanical records (owner-only by default — confirm if this should change).
- **App Admin (you).** A separate, platform-level role, not tied to any specific bus. Can view aggregate usage analytics across the whole app (signups, active owners/managers, buses, sheets logged) — never individual bus owners' financial data. This is your own operator view, not a bus-owner feature.

## 3. Core requirement: parallel phone + laptop access

No special engineering beyond building a properly responsive web app — since all data lives in Supabase (cloud), the same account logged in from a phone browser and a laptop browser sees the same live data, no sync step needed. This is a requirement to design responsively (not a separate native-app requirement), confirmed explicitly here so it isn't mistaken for something needing extra infrastructure.

## 4. Core entities

- **Bus** — one row per physical bus
- **Bus owners** — many-to-many, multiple owners per bus, multiple buses per owner
- **Bus managers** — many-to-many, current-month-only sheet access
- **Daily sheet** — one per bus per date (as before), now with support for extra custom line items
- **Tax record** — one per bus per quarterly due date
- **Insurance record** — policy history per bus
- **Tyre record** — one per physical tyre per bus (6 or more per bus)
- **Mechanical work record** — one per repair/part event per bus
- **Non-mechanical labor record** — one per non-mechanical labor cost per bus
- **App admin** — whitelist of platform-operator user IDs (you)

## 5. Daily collection sheet (unchanged core, plus custom fields)

**Header** (per sheet): Bus No / Vehicle No shown read-only from the bus record. Date via calendar picker. Driver, Conductor, Cleaner names — prefill from the bus's most recent prior sheet, editable, blank on first sheet (no Checker field — not used in Kerala).

**Fixed amount fields**, entered via numeric keypad with auto-advance in this order: Driver wage, Conductor wage, Cleaner wage (→ Batha computed as their sum), Diesel, Oil/Grease, Tyre, Spare Parts, Workshop, Stand Fee (defaults ₹55), Washing, Others (amount + optional note), Collection.

**Custom fields ("add extra"):** below the fixed fields, an "Add item" control lets the owner/manager add any number of extra one-off line items, each just a free-text label + amount (e.g. "Toll," "Fine," "Donation"). These are additive to the Expense total by default — same sign as all other expense rows — and are stored per-sheet, not as a reusable template unless the same label is typed again (no forced categorization).

**Computed**: Batha = Driver+Conductor+Cleaner wages. Expense = Batha + all fixed expense fields + sum of custom field amounts. Balance = Collection − Expense.

**Validation**: same two non-blocking warnings as before — Stand Fee ≠ 55, and negative Balance — never block save.

## 6. Tax tracking

Kerala private bus quarterly tax, due four times a year on fixed dates: **Feb 14, May 14, Aug 14, Nov 14**.

- For each bus, the app auto-generates a tax record for each upcoming due date (no manual creation needed for the recurring schedule) — amount and paid status filled in by the owner.
- Each record: due date, amount due (owner enters when known/paid), status (Pending / Paid), paid date (if paid), optional note.
- Dashboard surfaces upcoming/overdue tax due dates per bus as a clear reminder — not a push notification in this MVP, just visible on the bus's dashboard and in a "what needs attention" summary.

## 7. Insurance tracking

- Per bus: policy number, provider (optional), start date, expiry date, premium amount (optional).
- A bus can have multiple insurance records over time (renewal history) — the current policy is simply the one with the latest expiry date.
- Dashboard surfaces insurance expiring within 30 days as a clear warning on that bus's view.

## 8. Tyre tracking

Each bus has 6 or more tyres tracked individually (not as one combined "tyre expense" line — this is separate from the daily sheet's Tyre expense field, which stays as a simple day-to-day repair/top-up cost; this section is the durable per-tyre asset record).

Per tyre record:
- Position/label (free text — e.g. "Front Left," "Rear Right Inner 1" — since bus tyre layouts vary)
- Purchase date
- Serial number (optional)
- Case number — integer, how many times this tyre has been resolved/retreaded; a brand-new tyre starts at **Case 1**
- Optional notes

Tyres are listed per bus, sorted by position; the owner can add a new case entry when a tyre is retreaded/resolved again (increment case number), keeping a simple history rather than overwriting.

## 9. Mechanical work records

Per bus, log each repair/maintenance event:
- Date
- Part name (free text — e.g. "Clutch plate," "Brake shoe")
- Part cost
- Labor cost
- Notes (optional)

Total cost per record = Part cost + Labor cost, computed, not entered.

## 10. Non-mechanical labor costs

Separate simple log per bus for labor costs that aren't tied to a specific mechanical part — date, description, cost, optional notes. Kept distinct from mechanical work records since these don't have a "part" to log against.

## 11. Multi-bus dashboard (owner view)

- An owner who owns multiple buses lands on a **bus grid/list** first — one compact card per bus showing: bus name/registration, this month's Balance, any pending/overdue tax, any insurance expiring soon.
- Tapping a bus card opens that bus's full workspace: collection sheets, tax, insurance, tyres, mechanical records, reports — same structure as before, just scoped to one bus at a time once selected.
- An owner with only one bus can optionally skip the grid and land directly in that bus's workspace (reduces a redundant click for the common case) — implementation detail, not a hard requirement.
- A manager, who is only ever attached to specific buses (not "all of an owner's buses"), sees only the bus(es) they're a manager for, and only the current month's sheet-entry view — no tax/insurance/tyre/mechanical access, no other buses.

## 12. App Admin analytics (platform operator view, you)

- A separate `app_admins` whitelist table — a user must be explicitly added to it (via direct Supabase dashboard access, not self-service) to see this view.
- A dedicated admin-only route/dashboard showing aggregate, non-financial usage metrics only:
  - Total registered users
  - Total owners vs. total managers (by distinct `bus_owners`/`bus_managers` membership)
  - Total buses created
  - Sheets logged in the last 7/30 days (count, not content)
  - Active users in the last 7/30 days (distinct users who logged a sheet or action)
- This view **never** shows individual bus names, financial figures, or any specific owner's data — aggregate counts only, to respect every owner's business privacy while still letting you see whether the app is actually being used.
- Implemented as a `SECURITY DEFINER` RPC that checks caller membership in `app_admins` before returning any aggregate query result.

## 13. Design direction — professional CRM-minimal, not consumer-social

- Clean, minimal, data-dense-but-uncluttered layout — think Notion/Linear/a well-built CRM dashboard, not a flashy consumer app.
- Left sidebar (collapses to bottom nav on mobile) for primary sections: Dashboard, Collection Sheets, Tax, Insurance, Tyres, Mechanical, Reports.
- Numbers-first layout: key figures (Balance, pending tax, days logged) as clear stat cards at the top of each bus's workspace.
- Consistent micro-interactions: same save-confirmation pattern, same warning-banner style, same empty-state treatment across every module (sheets, tax, insurance, tyres, mechanical) — consistency reads as "professional" far more than any single flourish.
- Light theme as default (matches existing design direction already in use); keep forms dense but legible — this audience needs big touch targets and clear numerals, not whitespace-heavy marketing-site spacing.
- Responsive: sidebar on desktop ≥1024px, bottom nav + full-width stacked content on mobile.

## 14. Data model (Supabase / Postgres)

```sql
CREATE TABLE buses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  registration_number TEXT NOT NULL,
  name TEXT,
  route TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE bus_owners (
  bus_id UUID REFERENCES buses(id) ON DELETE CASCADE,
  owner_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT now(),
  PRIMARY KEY (bus_id, owner_id)
);

CREATE TABLE bus_managers (
  bus_id UUID REFERENCES buses(id) ON DELETE CASCADE,
  manager_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT now(),
  PRIMARY KEY (bus_id, manager_id)
);

CREATE TABLE daily_sheets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bus_id UUID REFERENCES buses(id) ON DELETE CASCADE,
  sheet_date DATE NOT NULL,
  driver_name TEXT,
  conductor_name TEXT,
  cleaner_name TEXT,
  driver_wage NUMERIC(10,2) DEFAULT 0,
  conductor_wage NUMERIC(10,2) DEFAULT 0,
  cleaner_wage NUMERIC(10,2) DEFAULT 0,
  diesel NUMERIC(10,2) DEFAULT 0,
  oil_grease NUMERIC(10,2) DEFAULT 0,
  tyre NUMERIC(10,2) DEFAULT 0,
  spare_parts NUMERIC(10,2) DEFAULT 0,
  workshop NUMERIC(10,2) DEFAULT 0,
  stand_fee NUMERIC(10,2) DEFAULT 55,
  washing NUMERIC(10,2) DEFAULT 0,
  others_amount NUMERIC(10,2) DEFAULT 0,
  others_note TEXT,
  collection NUMERIC(10,2) NOT NULL DEFAULT 0,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE (bus_id, sheet_date)
);

CREATE TABLE daily_sheet_custom_fields (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sheet_id UUID REFERENCES daily_sheets(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  amount NUMERIC(10,2) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE VIEW daily_sheets_computed AS
SELECT ds.*,
  (ds.driver_wage + ds.conductor_wage + ds.cleaner_wage) AS batha,
  (ds.driver_wage + ds.conductor_wage + ds.cleaner_wage + ds.diesel + ds.oil_grease + ds.tyre
   + ds.spare_parts + ds.workshop + ds.stand_fee + ds.washing + ds.others_amount
   + COALESCE(cf.custom_total, 0)) AS expense,
  ds.collection - (ds.driver_wage + ds.conductor_wage + ds.cleaner_wage + ds.diesel + ds.oil_grease
   + ds.tyre + ds.spare_parts + ds.workshop + ds.stand_fee + ds.washing + ds.others_amount
   + COALESCE(cf.custom_total, 0)) AS balance
FROM daily_sheets ds
LEFT JOIN (
  SELECT sheet_id, SUM(amount) AS custom_total
  FROM daily_sheet_custom_fields
  GROUP BY sheet_id
) cf ON cf.sheet_id = ds.id;

CREATE TABLE bus_tax_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bus_id UUID REFERENCES buses(id) ON DELETE CASCADE,
  due_date DATE NOT NULL,
  amount NUMERIC(10,2),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid')),
  paid_date DATE,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE (bus_id, due_date)
);

CREATE TABLE bus_insurance (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bus_id UUID REFERENCES buses(id) ON DELETE CASCADE,
  policy_number TEXT,
  provider TEXT,
  start_date DATE,
  expiry_date DATE NOT NULL,
  premium_amount NUMERIC(10,2),
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE bus_tyres (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bus_id UUID REFERENCES buses(id) ON DELETE CASCADE,
  position_label TEXT NOT NULL,
  purchase_date DATE,
  serial_number TEXT,
  case_number INTEGER NOT NULL DEFAULT 1,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE mechanical_works (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bus_id UUID REFERENCES buses(id) ON DELETE CASCADE,
  work_date DATE NOT NULL,
  part_name TEXT NOT NULL,
  part_cost NUMERIC(10,2) NOT NULL DEFAULT 0,
  labor_cost NUMERIC(10,2) NOT NULL DEFAULT 0,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE non_mechanical_labor (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bus_id UUID REFERENCES buses(id) ON DELETE CASCADE,
  work_date DATE NOT NULL,
  description TEXT NOT NULL,
  cost NUMERIC(10,2) NOT NULL DEFAULT 0,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE app_admins (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT now()
);
```

## 15. Row-Level Security

```sql
ALTER TABLE buses ENABLE ROW LEVEL SECURITY;
ALTER TABLE bus_owners ENABLE ROW LEVEL SECURITY;
ALTER TABLE bus_managers ENABLE ROW LEVEL SECURITY;
ALTER TABLE daily_sheets ENABLE ROW LEVEL SECURITY;
ALTER TABLE daily_sheet_custom_fields ENABLE ROW LEVEL SECURITY;
ALTER TABLE bus_tax_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE bus_insurance ENABLE ROW LEVEL SECURITY;
ALTER TABLE bus_tyres ENABLE ROW LEVEL SECURITY;
ALTER TABLE mechanical_works ENABLE ROW LEVEL SECURITY;
ALTER TABLE non_mechanical_labor ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_admins ENABLE ROW LEVEL SECURITY;

-- Owners: full access to everything for buses they own
CREATE POLICY "owners full access buses" ON buses FOR SELECT USING (
  id IN (SELECT bus_id FROM bus_owners WHERE owner_id = auth.uid()));

CREATE POLICY "owners manage sheets" ON daily_sheets FOR ALL USING (
  bus_id IN (SELECT bus_id FROM bus_owners WHERE owner_id = auth.uid()))
  WITH CHECK (bus_id IN (SELECT bus_id FROM bus_owners WHERE owner_id = auth.uid()));

CREATE POLICY "owners manage custom fields" ON daily_sheet_custom_fields FOR ALL USING (
  sheet_id IN (SELECT id FROM daily_sheets WHERE bus_id IN
    (SELECT bus_id FROM bus_owners WHERE owner_id = auth.uid())));

CREATE POLICY "owners manage tax" ON bus_tax_records FOR ALL USING (
  bus_id IN (SELECT bus_id FROM bus_owners WHERE owner_id = auth.uid()));

CREATE POLICY "owners manage insurance" ON bus_insurance FOR ALL USING (
  bus_id IN (SELECT bus_id FROM bus_owners WHERE owner_id = auth.uid()));

CREATE POLICY "owners manage tyres" ON bus_tyres FOR ALL USING (
  bus_id IN (SELECT bus_id FROM bus_owners WHERE owner_id = auth.uid()));

CREATE POLICY "owners manage mechanical" ON mechanical_works FOR ALL USING (
  bus_id IN (SELECT bus_id FROM bus_owners WHERE owner_id = auth.uid()));

CREATE POLICY "owners manage labor" ON non_mechanical_labor FOR ALL USING (
  bus_id IN (SELECT bus_id FROM bus_owners WHERE owner_id = auth.uid()));

-- Managers: current-month sheet entry only, nothing else
CREATE POLICY "managers insert current-month sheets" ON daily_sheets
  FOR INSERT WITH CHECK (
    bus_id IN (SELECT bus_id FROM bus_managers WHERE manager_id = auth.uid())
    AND date_trunc('month', sheet_date) = date_trunc('month', now()));

CREATE POLICY "managers edit current-month sheets" ON daily_sheets
  FOR UPDATE USING (
    bus_id IN (SELECT bus_id FROM bus_managers WHERE manager_id = auth.uid())
    AND date_trunc('month', sheet_date) = date_trunc('month', now()));

CREATE POLICY "managers view current-month sheets" ON daily_sheets
  FOR SELECT USING (
    bus_id IN (SELECT bus_id FROM bus_managers WHERE manager_id = auth.uid())
    AND date_trunc('month', sheet_date) = date_trunc('month', now()));

-- Self-membership visibility
CREATE POLICY "owners view own membership" ON bus_owners FOR SELECT USING (owner_id = auth.uid());
CREATE POLICY "managers view own membership" ON bus_managers FOR SELECT USING (manager_id = auth.uid());

-- Admin whitelist: a user may only check their own membership
CREATE POLICY "self check admin status" ON app_admins FOR SELECT USING (user_id = auth.uid());
```

As before: Postgres combines multiple permissive policies with OR, so an owner-who-is-also-manager still gets full owner access — the manager policies only bind users who are managers but not owners on that bus.

### Admin analytics RPC

```sql
CREATE OR REPLACE FUNCTION get_app_usage_stats()
RETURNS TABLE (
  total_users BIGINT,
  total_owners BIGINT,
  total_managers BIGINT,
  total_buses BIGINT,
  sheets_last_7_days BIGINT,
  sheets_last_30_days BIGINT,
  active_users_last_30_days BIGINT
)
SECURITY DEFINER
SET search_path = public
LANGUAGE plpgsql
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM app_admins WHERE user_id = auth.uid()) THEN
    RAISE EXCEPTION 'not authorized';
  END IF;

  RETURN QUERY SELECT
    (SELECT COUNT(*) FROM auth.users),
    (SELECT COUNT(DISTINCT owner_id) FROM bus_owners),
    (SELECT COUNT(DISTINCT manager_id) FROM bus_managers),
    (SELECT COUNT(*) FROM buses),
    (SELECT COUNT(*) FROM daily_sheets WHERE created_at >= now() - INTERVAL '7 days'),
    (SELECT COUNT(*) FROM daily_sheets WHERE created_at >= now() - INTERVAL '30 days'),
    (SELECT COUNT(DISTINCT created_by) FROM daily_sheets WHERE created_at >= now() - INTERVAL '30 days');
END;
$$;
```

### Atomic sheet save

Same pattern as before: a `save_daily_sheet` RPC inserts/updates the sheet and replaces both its fixed fields and `daily_sheet_custom_fields` rows in one transaction, validates caller is owner OR (manager AND current-month date), and returns a clear conflict if a sheet already exists for that bus/date.

## 16. Tax due-date generation

A scheduled function (Supabase cron / Edge Function on a schedule, or generated client-side on bus creation + yearly) creates the four `bus_tax_records` rows per bus per year (Feb 14, May 14, Aug 14, Nov 14), status `pending`, amount `null` until the owner fills it in. Simpler MVP alternative: generate the current year's four rows at bus-creation time, and add a lightweight "generate next year's tax dates" action the owner can trigger manually from the Tax screen — avoids needing a cron job for MVP.

## 17. Explicitly out of scope (this phase)

- OCR / camera scanning (separate project now, not part of this app)
- WhatsApp or conductor/driver-facing interface
- Manager access to tax, insurance, tyres, or mechanical records (owner-only for now — revisit if needed)
- Automated tax/insurance payment processing — status tracking only, no payment gateway
- Push notifications — dashboard-surfaced warnings only in this MVP
- Native mobile app — responsive web only
- Per-tyre cost-per-km or predictive wear analytics — just the record-keeping fields requested

## 18. Technical stack

- React + Vite + TypeScript, Tailwind CSS, responsive sidebar/bottom-nav shell
- Supabase Postgres, Auth, RLS
- Recharts for reports
- Vitest + Playwright
- GitHub Actions → GitHub Pages or Vercel (your call, consistent with prior project)

## 19. Acceptance tests

1. An owner with 3 buses sees a bus grid on login; selecting one scopes all subsequent views to that bus.
2. A second owner added to `bus_owners` for the same bus sees identical full data (sheets, tax, insurance, tyres, mechanical).
3. A manager can create/edit only current-month sheets for their assigned bus and cannot see tax, insurance, tyre, or mechanical screens at all.
4. Adding a custom field to a sheet correctly adds its amount into that sheet's computed Expense and Balance.
5. Tax records for Feb 14 / May 14 / Aug 14 / Nov 14 exist for a newly created bus for the current year.
6. Marking a tax record Paid requires a paid date and updates status correctly.
7. Insurance expiring within 30 days surfaces a dashboard warning on that bus.
8. Adding a tyre case-number increment preserves prior case history (not an overwrite).
9. A mechanical work record's total (part cost + labor cost) is computed correctly.
10. A user in `app_admins` can call the usage-stats RPC and see aggregate counts only, no per-bus financial data; a non-admin user calling it is rejected.
11. The same account logged in from a phone browser and a laptop browser shows identical live data with no manual sync step.
12. `npm run build`, unit tests, and Playwright tests pass.

## 20. Delivery order

### Phase 1 — Foundation
New repo, Vite/React/TypeScript/Tailwind responsive shell (sidebar desktop / bottom-nav mobile), Supabase project, full schema + RLS from Section 14-15, auth.

### Phase 2 — Core: multi-bus + daily sheets
Bus CRUD, bus_owners/bus_managers, bus grid dashboard, manual sheet entry form (numeric keypad, auto-advance, live totals, custom fields), duplicate-date handling, manager current-month restriction.

### Phase 3 — Business modules
Tax tracking (auto-generated quarterly records), insurance tracking, tyre tracking, mechanical + non-mechanical labor logs — one module at a time, each with its own simple list + add/edit form.

### Phase 4 — Reports, admin analytics, polish
Per-bus and cross-bus reports (Recharts), dashboard warnings (tax due, insurance expiring), app_admins usage-stats view, micro-interaction consistency pass (save confirmations, empty states), full responsive QA on phone + laptop.

### Phase 5 — Release
Tests, CI/CD, deployment, final security review (RLS verified for every new table, admin RPC rejects non-admins).

## 21. Definition of done

An owner can manage multiple buses from one account, shared transparently with co-owners, with a manager role restricted to current-month data entry only. Beyond daily collection sheets (with support for ad-hoc custom line items), the app tracks quarterly tax due dates, insurance expiry, individual tyre history, and mechanical/labor costs per bus — all manually entered, all calculations done by the software. The same account works identically from phone and laptop. A separate, privacy-respecting admin view lets the platform operator see aggregate usage without exposing any owner's financial data.