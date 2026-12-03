-- 002_rls_and_rpcs.sql
-- Row-Level Security policies and transactional RPCs

-- Enable RLS on every table in public
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.buses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bus_owners ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bus_managers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_sheets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_sheet_custom_fields ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bus_tax_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bus_insurance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bus_tyres ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bus_tyre_cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mechanical_works ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.non_mechanical_labor ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_admins ENABLE ROW LEVEL SECURITY;

-- Helper predicates (SECURITY DEFINER to avoid recursive RLS on bus_owners/bus_managers)
CREATE OR REPLACE FUNCTION public.is_bus_owner(p_bus_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.bus_owners
    WHERE bus_id = p_bus_id
      AND owner_id = (SELECT auth.uid())
  );
$$;

CREATE OR REPLACE FUNCTION public.is_bus_manager(p_bus_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.bus_managers
    WHERE bus_id = p_bus_id
      AND manager_id = (SELECT auth.uid())
  );
$$;

CREATE OR REPLACE FUNCTION public.is_current_ist_month(p_date DATE)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT date_trunc('month', p_date::timestamp)
       = date_trunc('month', (now() AT TIME ZONE 'Asia/Kolkata')::date::timestamp);
$$;

REVOKE ALL ON FUNCTION public.is_bus_owner(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_bus_owner(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.is_bus_manager(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_bus_manager(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.is_current_ist_month(DATE) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_current_ist_month(DATE) TO authenticated;

-- Profiles: users can view/update their own profile, plus profiles of co-owners/managers on shared buses
CREATE POLICY "users view own or shared bus profiles" ON public.profiles
  FOR SELECT TO authenticated
  USING (
    id = (SELECT auth.uid())
    OR id IN (
      SELECT bo2.owner_id FROM public.bus_owners bo2
      WHERE public.is_bus_owner(bo2.bus_id)
    )
    OR id IN (
      SELECT bm.manager_id FROM public.bus_managers bm
      WHERE public.is_bus_owner(bm.bus_id)
    )
  );

CREATE POLICY "users update own profile" ON public.profiles
  FOR UPDATE TO authenticated
  USING (id = (SELECT auth.uid()))
  WITH CHECK (id = (SELECT auth.uid()));

-- Buses: owners manage their buses; managers can view assigned buses
CREATE POLICY "owners and managers view assigned buses" ON public.buses
  FOR SELECT TO authenticated
  USING (public.is_bus_owner(id) OR public.is_bus_manager(id));

CREATE POLICY "owners update buses" ON public.buses
  FOR UPDATE TO authenticated
  USING (public.is_bus_owner(id))
  WITH CHECK (public.is_bus_owner(id));

CREATE POLICY "owners delete buses" ON public.buses
  FOR DELETE TO authenticated
  USING (public.is_bus_owner(id));

-- Bus owners & managers memberships
CREATE POLICY "owners view bus owners" ON public.bus_owners
  FOR SELECT TO authenticated
  USING (owner_id = (SELECT auth.uid()) OR public.is_bus_owner(bus_id));

CREATE POLICY "owners manage bus owners" ON public.bus_owners
  FOR DELETE TO authenticated
  USING (public.is_bus_owner(bus_id));

CREATE POLICY "managers view own and owners view bus managers" ON public.bus_managers
  FOR SELECT TO authenticated
  USING (manager_id = (SELECT auth.uid()) OR public.is_bus_owner(bus_id));

CREATE POLICY "owners remove bus managers" ON public.bus_managers
  FOR DELETE TO authenticated
  USING (public.is_bus_owner(bus_id));

-- Daily sheets: Owners full access; Managers current IST calendar month only
CREATE POLICY "owners manage sheets" ON public.daily_sheets
  FOR ALL TO authenticated
  USING (public.is_bus_owner(bus_id))
  WITH CHECK (public.is_bus_owner(bus_id));

CREATE POLICY "managers view current-month sheets" ON public.daily_sheets
  FOR SELECT TO authenticated
  USING (public.is_bus_manager(bus_id) AND public.is_current_ist_month(sheet_date));

CREATE POLICY "managers insert current-month sheets" ON public.daily_sheets
  FOR INSERT TO authenticated
  WITH CHECK (public.is_bus_manager(bus_id) AND public.is_current_ist_month(sheet_date));

CREATE POLICY "managers update current-month sheets" ON public.daily_sheets
  FOR UPDATE TO authenticated
  USING (public.is_bus_manager(bus_id) AND public.is_current_ist_month(sheet_date))
  WITH CHECK (public.is_bus_manager(bus_id) AND public.is_current_ist_month(sheet_date));

-- Custom fields: Owners full access; Managers current IST calendar month only
CREATE POLICY "owners manage custom fields" ON public.daily_sheet_custom_fields
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.daily_sheets ds
      WHERE ds.id = sheet_id AND public.is_bus_owner(ds.bus_id)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.daily_sheets ds
      WHERE ds.id = sheet_id AND public.is_bus_owner(ds.bus_id)
    )
  );

CREATE POLICY "managers view current-month custom fields" ON public.daily_sheet_custom_fields
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.daily_sheets ds
      WHERE ds.id = sheet_id
        AND public.is_bus_manager(ds.bus_id)
        AND public.is_current_ist_month(ds.sheet_date)
    )
  );

CREATE POLICY "managers insert current-month custom fields" ON public.daily_sheet_custom_fields
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.daily_sheets ds
      WHERE ds.id = sheet_id
        AND public.is_bus_manager(ds.bus_id)
        AND public.is_current_ist_month(ds.sheet_date)
    )
  );

CREATE POLICY "managers update current-month custom fields" ON public.daily_sheet_custom_fields
  FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.daily_sheets ds
      WHERE ds.id = sheet_id
        AND public.is_bus_manager(ds.bus_id)
        AND public.is_current_ist_month(ds.sheet_date)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.daily_sheets ds
      WHERE ds.id = sheet_id
        AND public.is_bus_manager(ds.bus_id)
        AND public.is_current_ist_month(ds.sheet_date)
    )
  );

CREATE POLICY "managers delete current-month custom fields" ON public.daily_sheet_custom_fields
  FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.daily_sheets ds
      WHERE ds.id = sheet_id
        AND public.is_bus_manager(ds.bus_id)
        AND public.is_current_ist_month(ds.sheet_date)
    )
  );

-- Owner-only business modules
CREATE POLICY "owners manage tax" ON public.bus_tax_records
  FOR ALL TO authenticated
  USING (public.is_bus_owner(bus_id))
  WITH CHECK (public.is_bus_owner(bus_id));

CREATE POLICY "owners manage insurance" ON public.bus_insurance
  FOR ALL TO authenticated
  USING (public.is_bus_owner(bus_id))
  WITH CHECK (public.is_bus_owner(bus_id));

CREATE POLICY "owners manage tyres" ON public.bus_tyres
  FOR ALL TO authenticated
  USING (public.is_bus_owner(bus_id))
  WITH CHECK (public.is_bus_owner(bus_id));

CREATE POLICY "owners manage tyre cases" ON public.bus_tyre_cases
  FOR ALL TO authenticated
  USING (public.is_bus_owner(bus_id))
  WITH CHECK (public.is_bus_owner(bus_id));

CREATE POLICY "owners manage mechanical" ON public.mechanical_works
  FOR ALL TO authenticated
  USING (public.is_bus_owner(bus_id))
  WITH CHECK (public.is_bus_owner(bus_id));

CREATE POLICY "owners manage labor" ON public.non_mechanical_labor
  FOR ALL TO authenticated
  USING (public.is_bus_owner(bus_id))
  WITH CHECK (public.is_bus_owner(bus_id));

-- App admins: self-check only
CREATE POLICY "self check admin status" ON public.app_admins
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

-- RPC: Atomically create a bus, attach caller as owner, and generate current year's quarterly tax dates
CREATE OR REPLACE FUNCTION public.create_bus_with_owner(
  p_registration_number TEXT,
  p_name TEXT DEFAULT NULL,
  p_route TEXT DEFAULT NULL
)
RETURNS public.buses
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_bus public.buses;
  v_year INTEGER := EXTRACT(YEAR FROM (now() AT TIME ZONE 'Asia/Kolkata')::date)::INTEGER;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF trim(COALESCE(p_registration_number, '')) = '' THEN
    RAISE EXCEPTION 'Registration number is required';
  END IF;

  INSERT INTO public.buses (registration_number, name, route)
  VALUES (
    upper(trim(p_registration_number)),
    NULLIF(trim(COALESCE(p_name, '')), ''),
    NULLIF(trim(COALESCE(p_route, '')), '')
  )
  RETURNING * INTO v_bus;

  INSERT INTO public.bus_owners (bus_id, owner_id)
  VALUES (v_bus.id, v_user_id);

  INSERT INTO public.bus_tax_records (bus_id, due_date, status)
  VALUES
    (v_bus.id, make_date(v_year, 2, 14), 'pending'),
    (v_bus.id, make_date(v_year, 5, 14), 'pending'),
    (v_bus.id, make_date(v_year, 8, 14), 'pending'),
    (v_bus.id, make_date(v_year, 11, 14), 'pending')
  ON CONFLICT (bus_id, due_date) DO NOTHING;

  RETURN v_bus;
END;
$$;

REVOKE ALL ON FUNCTION public.create_bus_with_owner(TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_bus_with_owner(TEXT, TEXT, TEXT) TO authenticated;

-- RPC: Add a co-owner or manager by email (owner-only)
CREATE OR REPLACE FUNCTION public.add_bus_member(
  p_bus_id UUID,
  p_email TEXT,
  p_role TEXT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id UUID := auth.uid();
  v_target_id UUID;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.bus_owners
    WHERE bus_id = p_bus_id AND owner_id = v_caller_id
  ) THEN
    RAISE EXCEPTION 'Only an owner of this bus can manage team members';
  END IF;

  IF p_role NOT IN ('owner', 'manager') THEN
    RAISE EXCEPTION 'Invalid role: must be owner or manager';
  END IF;

  SELECT id INTO v_target_id
  FROM auth.users
  WHERE lower(email) = lower(trim(p_email))
  LIMIT 1;

  IF v_target_id IS NULL THEN
    RAISE EXCEPTION 'No registered user found with email %', trim(p_email);
  END IF;

  IF p_role = 'owner' THEN
    INSERT INTO public.bus_owners (bus_id, owner_id)
    VALUES (p_bus_id, v_target_id)
    ON CONFLICT DO NOTHING;
  ELSE
    INSERT INTO public.bus_managers (bus_id, manager_id)
    VALUES (p_bus_id, v_target_id)
    ON CONFLICT DO NOTHING;
  END IF;

  RETURN v_target_id;
END;
$$;

REVOKE ALL ON FUNCTION public.add_bus_member(UUID, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.add_bus_member(UUID, TEXT, TEXT) TO authenticated;

-- RPC: Atomic daily sheet + custom fields save with conflict protection
CREATE OR REPLACE FUNCTION public.save_daily_sheet(
  p_sheet_id UUID,
  p_bus_id UUID,
  p_sheet_date DATE,
  p_driver_name TEXT,
  p_conductor_name TEXT,
  p_cleaner_name TEXT,
  p_driver_wage NUMERIC,
  p_conductor_wage NUMERIC,
  p_cleaner_wage NUMERIC,
  p_diesel NUMERIC,
  p_oil_grease NUMERIC,
  p_tyre NUMERIC,
  p_spare_parts NUMERIC,
  p_workshop NUMERIC,
  p_stand_fee NUMERIC,
  p_washing NUMERIC,
  p_others_amount NUMERIC,
  p_others_note TEXT,
  p_collection NUMERIC,
  p_custom_fields JSONB DEFAULT '[]'::jsonb
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_is_owner BOOLEAN;
  v_is_manager BOOLEAN;
  v_existing_id UUID;
  v_saved_id UUID;
  v_item JSONB;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.bus_owners WHERE bus_id = p_bus_id AND owner_id = v_user_id
  ) INTO v_is_owner;

  SELECT EXISTS (
    SELECT 1 FROM public.bus_managers WHERE bus_id = p_bus_id AND manager_id = v_user_id
  ) INTO v_is_manager;

  IF NOT v_is_owner THEN
    IF NOT v_is_manager THEN
      RAISE EXCEPTION 'Access denied for this bus';
    END IF;
    IF NOT public.is_current_ist_month(p_sheet_date) THEN
      RAISE EXCEPTION 'Managers can only create or edit sheets for the current calendar month';
    END IF;
  END IF;

  IF p_sheet_id IS NULL THEN
    SELECT id INTO v_existing_id
    FROM public.daily_sheets
    WHERE bus_id = p_bus_id AND sheet_date = p_sheet_date;

    IF v_existing_id IS NOT NULL THEN
      RAISE EXCEPTION 'DUPLICATE_SHEET_DATE:%', v_existing_id;
    END IF;

    INSERT INTO public.daily_sheets (
      bus_id, sheet_date, driver_name, conductor_name, cleaner_name,
      driver_wage, conductor_wage, cleaner_wage, diesel, oil_grease,
      tyre, spare_parts, workshop, stand_fee, washing,
      others_amount, others_note, collection, created_by
    ) VALUES (
      p_bus_id, p_sheet_date,
      NULLIF(trim(COALESCE(p_driver_name, '')), ''),
      NULLIF(trim(COALESCE(p_conductor_name, '')), ''),
      NULLIF(trim(COALESCE(p_cleaner_name, '')), ''),
      COALESCE(p_driver_wage, 0),
      COALESCE(p_conductor_wage, 0),
      COALESCE(p_cleaner_wage, 0),
      COALESCE(p_diesel, 0),
      COALESCE(p_oil_grease, 0),
      COALESCE(p_tyre, 0),
      COALESCE(p_spare_parts, 0),
      COALESCE(p_workshop, 0),
      COALESCE(p_stand_fee, 55),
      COALESCE(p_washing, 0),
      COALESCE(p_others_amount, 0),
      NULLIF(trim(COALESCE(p_others_note, '')), ''),
      COALESCE(p_collection, 0),
      v_user_id
    )
    RETURNING id INTO v_saved_id;
  ELSE
    UPDATE public.daily_sheets
    SET
      sheet_date = p_sheet_date,
      driver_name = NULLIF(trim(COALESCE(p_driver_name, '')), ''),
      conductor_name = NULLIF(trim(COALESCE(p_conductor_name, '')), ''),
      cleaner_name = NULLIF(trim(COALESCE(p_cleaner_name, '')), ''),
      driver_wage = COALESCE(p_driver_wage, 0),
      conductor_wage = COALESCE(p_conductor_wage, 0),
      cleaner_wage = COALESCE(p_cleaner_wage, 0),
      diesel = COALESCE(p_diesel, 0),
      oil_grease = COALESCE(p_oil_grease, 0),
      tyre = COALESCE(p_tyre, 0),
      spare_parts = COALESCE(p_spare_parts, 0),
      workshop = COALESCE(p_workshop, 0),
      stand_fee = COALESCE(p_stand_fee, 55),
      washing = COALESCE(p_washing, 0),
      others_amount = COALESCE(p_others_amount, 0),
      others_note = NULLIF(trim(COALESCE(p_others_note, '')), ''),
      collection = COALESCE(p_collection, 0)
    WHERE id = p_sheet_id
      AND bus_id = p_bus_id
      AND (v_is_owner OR public.is_current_ist_month(sheet_date))
    RETURNING id INTO v_saved_id;

    IF v_saved_id IS NULL THEN
      RAISE EXCEPTION 'Sheet not found or access denied';
    END IF;

    DELETE FROM public.daily_sheet_custom_fields WHERE sheet_id = v_saved_id;
  END IF;

  IF p_custom_fields IS NOT NULL AND jsonb_typeof(p_custom_fields) = 'array' THEN
    FOR v_item IN SELECT * FROM jsonb_array_elements(p_custom_fields)
    LOOP
      IF trim(COALESCE(v_item->>'label', '')) <> '' THEN
        INSERT INTO public.daily_sheet_custom_fields (sheet_id, label, amount)
        VALUES (
          v_saved_id,
          trim(v_item->>'label'),
          COALESCE((v_item->>'amount')::NUMERIC(10,2), 0)
        );
      END IF;
    END LOOP;
  END IF;

  RETURN v_saved_id;
END;
$$;

REVOKE ALL ON FUNCTION public.save_daily_sheet(
  UUID, UUID, DATE, TEXT, TEXT, TEXT, NUMERIC, NUMERIC, NUMERIC,
  NUMERIC, NUMERIC, NUMERIC, NUMERIC, NUMERIC, NUMERIC, NUMERIC,
  NUMERIC, TEXT, NUMERIC, JSONB
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.save_daily_sheet(
  UUID, UUID, DATE, TEXT, TEXT, TEXT, NUMERIC, NUMERIC, NUMERIC,
  NUMERIC, NUMERIC, NUMERIC, NUMERIC, NUMERIC, NUMERIC, NUMERIC,
  NUMERIC, TEXT, NUMERIC, JSONB
) TO authenticated;

-- RPC: Aggregate-only app usage analytics for whitelisted app_admins
CREATE OR REPLACE FUNCTION public.get_app_usage_stats()
RETURNS TABLE (
  total_users BIGINT,
  total_owners BIGINT,
  total_managers BIGINT,
  total_buses BIGINT,
  sheets_last_7_days BIGINT,
  sheets_last_30_days BIGINT,
  active_users_last_30_days BIGINT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.app_admins WHERE user_id = auth.uid()) THEN
    RAISE EXCEPTION 'not authorized';
  END IF;

  RETURN QUERY SELECT
    (SELECT COUNT(*) FROM auth.users),
    (SELECT COUNT(DISTINCT owner_id) FROM public.bus_owners),
    (SELECT COUNT(DISTINCT manager_id) FROM public.bus_managers),
    (SELECT COUNT(*) FROM public.buses),
    (SELECT COUNT(*) FROM public.daily_sheets WHERE created_at >= now() - INTERVAL '7 days'),
    (SELECT COUNT(*) FROM public.daily_sheets WHERE created_at >= now() - INTERVAL '30 days'),
    (SELECT COUNT(DISTINCT created_by) FROM public.daily_sheets WHERE created_at >= now() - INTERVAL '30 days');
END;
$$;

REVOKE ALL ON FUNCTION public.get_app_usage_stats() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_app_usage_stats() TO authenticated;
