-- Ensure live multi-device sync via Supabase Realtime works on all workspace tables
DO $$
DECLARE
  v_table TEXT;
  v_tables TEXT[] := ARRAY[
    'buses',
    'bus_owners',
    'bus_managers',
    'daily_sheets',
    'daily_sheet_custom_fields',
    'bus_tax_records',
    'bus_insurance',
    'bus_tyres',
    'bus_tyre_cases',
    'mechanical_works',
    'non_mechanical_labor'
  ];
BEGIN
  FOREACH v_table IN ARRAY v_tables
  LOOP
    IF NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = v_table
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', v_table);
    END IF;
  END LOOP;
END;
$$;
