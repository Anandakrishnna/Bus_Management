-- 001_initial_schema.sql
-- Core schema for Manager (Bus Business Operations)

-- Updated-at trigger helper
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- User profiles (synced from auth.users for safe member lookup & display)
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  full_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX idx_profiles_email_lower ON public.profiles (lower(email));

CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name)
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    NULLIF(trim(COALESCE(NEW.raw_user_meta_data->>'full_name', '')), '')
  )
  ON CONFLICT (id) DO UPDATE
    SET email = EXCLUDED.email,
        full_name = COALESCE(EXCLUDED.full_name, public.profiles.full_name),
        updated_at = now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Buses
CREATE TABLE public.buses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  registration_number TEXT NOT NULL,
  name TEXT,
  route TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_buses_updated_at
  BEFORE UPDATE ON public.buses
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Bus owners (many-to-many)
CREATE TABLE public.bus_owners (
  bus_id UUID NOT NULL REFERENCES public.buses(id) ON DELETE CASCADE,
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (bus_id, owner_id)
);

CREATE INDEX idx_bus_owners_owner_id ON public.bus_owners (owner_id);

-- Bus managers (many-to-many, current-month daily sheets only)
CREATE TABLE public.bus_managers (
  bus_id UUID NOT NULL REFERENCES public.buses(id) ON DELETE CASCADE,
  manager_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (bus_id, manager_id)
);

CREATE INDEX idx_bus_managers_manager_id ON public.bus_managers (manager_id);

-- Daily collection sheets
CREATE TABLE public.daily_sheets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bus_id UUID NOT NULL REFERENCES public.buses(id) ON DELETE CASCADE,
  sheet_date DATE NOT NULL,
  driver_name TEXT,
  conductor_name TEXT,
  cleaner_name TEXT,
  driver_wage NUMERIC(10,2) NOT NULL DEFAULT 0,
  conductor_wage NUMERIC(10,2) NOT NULL DEFAULT 0,
  cleaner_wage NUMERIC(10,2) NOT NULL DEFAULT 0,
  diesel NUMERIC(10,2) NOT NULL DEFAULT 0,
  oil_grease NUMERIC(10,2) NOT NULL DEFAULT 0,
  tyre NUMERIC(10,2) NOT NULL DEFAULT 0,
  spare_parts NUMERIC(10,2) NOT NULL DEFAULT 0,
  workshop NUMERIC(10,2) NOT NULL DEFAULT 0,
  stand_fee NUMERIC(10,2) NOT NULL DEFAULT 55,
  washing NUMERIC(10,2) NOT NULL DEFAULT 0,
  others_amount NUMERIC(10,2) NOT NULL DEFAULT 0,
  others_note TEXT,
  collection NUMERIC(10,2) NOT NULL DEFAULT 0,
  created_by UUID REFERENCES auth.users(id) DEFAULT auth.uid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (bus_id, sheet_date)
);

CREATE INDEX idx_daily_sheets_bus_date ON public.daily_sheets (bus_id, sheet_date DESC);
CREATE INDEX idx_daily_sheets_created_at ON public.daily_sheets (created_at DESC);

CREATE TRIGGER trg_daily_sheets_updated_at
  BEFORE UPDATE ON public.daily_sheets
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Custom extra expense items per daily sheet
CREATE TABLE public.daily_sheet_custom_fields (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sheet_id UUID NOT NULL REFERENCES public.daily_sheets(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  amount NUMERIC(10,2) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_daily_sheet_custom_fields_sheet_id ON public.daily_sheet_custom_fields (sheet_id);

-- Computed view (security_invoker = true preserves RLS on underlying tables)
CREATE VIEW public.daily_sheets_computed
WITH (security_invoker = true) AS
SELECT
  ds.*,
  (ds.driver_wage + ds.conductor_wage + ds.cleaner_wage) AS batha,
  (
    ds.driver_wage + ds.conductor_wage + ds.cleaner_wage +
    ds.diesel + ds.oil_grease + ds.tyre + ds.spare_parts +
    ds.workshop + ds.stand_fee + ds.washing + ds.others_amount +
    COALESCE(cf.custom_total, 0)
  ) AS expense,
  ds.collection - (
    ds.driver_wage + ds.conductor_wage + ds.cleaner_wage +
    ds.diesel + ds.oil_grease + ds.tyre + ds.spare_parts +
    ds.workshop + ds.stand_fee + ds.washing + ds.others_amount +
    COALESCE(cf.custom_total, 0)
  ) AS balance
FROM public.daily_sheets ds
LEFT JOIN (
  SELECT sheet_id, SUM(amount) AS custom_total
  FROM public.daily_sheet_custom_fields
  GROUP BY sheet_id
) cf ON cf.sheet_id = ds.id;

-- Quarterly tax records (Feb 14, May 14, Aug 14, Nov 14)
CREATE TABLE public.bus_tax_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bus_id UUID NOT NULL REFERENCES public.buses(id) ON DELETE CASCADE,
  due_date DATE NOT NULL,
  amount NUMERIC(10,2),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid')),
  paid_date DATE,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (bus_id, due_date)
);

CREATE INDEX idx_bus_tax_records_bus_due ON public.bus_tax_records (bus_id, due_date);

CREATE TRIGGER trg_bus_tax_records_updated_at
  BEFORE UPDATE ON public.bus_tax_records
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Insurance policy history per bus
CREATE TABLE public.bus_insurance (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bus_id UUID NOT NULL REFERENCES public.buses(id) ON DELETE CASCADE,
  policy_number TEXT,
  provider TEXT,
  start_date DATE,
  expiry_date DATE NOT NULL,
  premium_amount NUMERIC(10,2),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_bus_insurance_bus_expiry ON public.bus_insurance (bus_id, expiry_date DESC);

CREATE TRIGGER trg_bus_insurance_updated_at
  BEFORE UPDATE ON public.bus_insurance
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Physical tyre records per bus
CREATE TABLE public.bus_tyres (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bus_id UUID NOT NULL REFERENCES public.buses(id) ON DELETE CASCADE,
  position_label TEXT NOT NULL,
  purchase_date DATE,
  serial_number TEXT,
  case_number INTEGER NOT NULL DEFAULT 1 CHECK (case_number >= 1),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_bus_tyres_bus_position ON public.bus_tyres (bus_id, position_label);

CREATE TRIGGER trg_bus_tyres_updated_at
  BEFORE UPDATE ON public.bus_tyres
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Preserved case/retread history per physical tyre (never overwrites prior cases)
CREATE TABLE public.bus_tyre_cases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tyre_id UUID NOT NULL REFERENCES public.bus_tyres(id) ON DELETE CASCADE,
  bus_id UUID NOT NULL REFERENCES public.buses(id) ON DELETE CASCADE,
  case_number INTEGER NOT NULL CHECK (case_number >= 1),
  event_date DATE NOT NULL DEFAULT ((now() AT TIME ZONE 'Asia/Kolkata')::date),
  serial_number TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tyre_id, case_number)
);

CREATE INDEX idx_bus_tyre_cases_tyre_id ON public.bus_tyre_cases (tyre_id, case_number DESC);
CREATE INDEX idx_bus_tyre_cases_bus_id ON public.bus_tyre_cases (bus_id);

-- Mechanical work records
CREATE TABLE public.mechanical_works (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bus_id UUID NOT NULL REFERENCES public.buses(id) ON DELETE CASCADE,
  work_date DATE NOT NULL,
  part_name TEXT NOT NULL,
  part_cost NUMERIC(10,2) NOT NULL DEFAULT 0,
  labor_cost NUMERIC(10,2) NOT NULL DEFAULT 0,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_mechanical_works_bus_date ON public.mechanical_works (bus_id, work_date DESC);

-- Non-mechanical labor records
CREATE TABLE public.non_mechanical_labor (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bus_id UUID NOT NULL REFERENCES public.buses(id) ON DELETE CASCADE,
  work_date DATE NOT NULL,
  description TEXT NOT NULL,
  cost NUMERIC(10,2) NOT NULL DEFAULT 0,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_non_mechanical_labor_bus_date ON public.non_mechanical_labor (bus_id, work_date DESC);

-- Platform-level operator whitelist
CREATE TABLE public.app_admins (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
