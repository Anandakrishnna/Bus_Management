-- Add vehicle registration year and annual break/brake test date to buses
ALTER TABLE public.buses
  ADD COLUMN IF NOT EXISTS registration_year INTEGER
    CHECK (registration_year IS NULL OR (registration_year >= 1980 AND registration_year <= 2100)),
  ADD COLUMN IF NOT EXISTS brake_date DATE;

-- Drop legacy 3-argument signature so PostgREST resolves the 8-argument signature cleanly
DROP FUNCTION IF EXISTS public.create_bus_with_owner(TEXT, TEXT, TEXT);

CREATE OR REPLACE FUNCTION public.create_bus_with_owner(
  p_registration_number TEXT,
  p_name TEXT DEFAULT NULL,
  p_route TEXT DEFAULT NULL,
  p_registration_year INTEGER DEFAULT NULL,
  p_brake_date DATE DEFAULT NULL,
  p_insurance_start_date DATE DEFAULT NULL,
  p_insurance_expiry_date DATE DEFAULT NULL,
  p_last_tax_paid_due_date DATE DEFAULT NULL
)
RETURNS public.buses
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_bus public.buses;
  v_today DATE := (now() AT TIME ZONE 'Asia/Kolkata')::date;
  v_year INTEGER := EXTRACT(YEAR FROM v_today)::INTEGER;
  v_quarters DATE[] := ARRAY[
    make_date(v_year, 2, 14),
    make_date(v_year, 5, 14),
    make_date(v_year, 8, 14),
    make_date(v_year, 11, 14)
  ];
  v_q DATE;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF trim(COALESCE(p_registration_number, '')) = '' THEN
    RAISE EXCEPTION 'Registration number is required';
  END IF;

  IF p_registration_year IS NOT NULL AND (p_registration_year < 1980 OR p_registration_year > v_year + 1) THEN
    RAISE EXCEPTION 'Invalid vehicle registration year';
  END IF;

  IF p_insurance_start_date IS NOT NULL AND p_insurance_expiry_date IS NOT NULL
     AND p_insurance_expiry_date < p_insurance_start_date THEN
    RAISE EXCEPTION 'Insurance end date must be on or after start date';
  END IF;

  INSERT INTO public.buses (registration_number, name, route, registration_year, brake_date)
  VALUES (
    upper(trim(p_registration_number)),
    NULLIF(trim(COALESCE(p_name, '')), ''),
    NULLIF(trim(COALESCE(p_route, '')), ''),
    p_registration_year,
    p_brake_date
  )
  RETURNING * INTO v_bus;

  INSERT INTO public.bus_owners (bus_id, owner_id)
  VALUES (v_bus.id, v_user_id);

  IF p_insurance_expiry_date IS NOT NULL THEN
    INSERT INTO public.bus_insurance (bus_id, policy_number, start_date, expiry_date)
    VALUES (
      v_bus.id,
      'Initial Policy',
      p_insurance_start_date,
      p_insurance_expiry_date
    );
  END IF;

  FOREACH v_q IN ARRAY v_quarters
  LOOP
    IF p_last_tax_paid_due_date IS NOT NULL AND v_q <= p_last_tax_paid_due_date THEN
      INSERT INTO public.bus_tax_records (bus_id, due_date, status, paid_date, notes)
      VALUES (v_bus.id, v_q, 'paid', LEAST(v_q, v_today), 'Marked paid during registration')
      ON CONFLICT (bus_id, due_date) DO NOTHING;
    ELSE
      INSERT INTO public.bus_tax_records (bus_id, due_date, status)
      VALUES (v_bus.id, v_q, 'pending')
      ON CONFLICT (bus_id, due_date) DO NOTHING;
    END IF;
  END LOOP;

  RETURN v_bus;
END;
$$;

REVOKE ALL ON FUNCTION public.create_bus_with_owner(TEXT, TEXT, TEXT, INTEGER, DATE, DATE, DATE, DATE) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.create_bus_with_owner(TEXT, TEXT, TEXT, INTEGER, DATE, DATE, DATE, DATE) FROM anon;
GRANT EXECUTE ON FUNCTION public.create_bus_with_owner(TEXT, TEXT, TEXT, INTEGER, DATE, DATE, DATE, DATE) TO authenticated;
