-- Annual Break options & Break workshop expense tracking per bus
CREATE TABLE IF NOT EXISTS public.bus_break_expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bus_id UUID NOT NULL REFERENCES public.buses(id) ON DELETE CASCADE,
  expense_date DATE NOT NULL,
  work_type TEXT NOT NULL CHECK (length(trim(work_type)) > 0),
  shop_name TEXT NOT NULL CHECK (length(trim(shop_name)) > 0),
  amount NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (amount >= 0),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_bus_break_expenses_bus_date
  ON public.bus_break_expenses (bus_id, expense_date DESC);

DROP TRIGGER IF EXISTS trg_bus_break_expenses_updated_at ON public.bus_break_expenses;
CREATE TRIGGER trg_bus_break_expenses_updated_at
  BEFORE UPDATE ON public.bus_break_expenses
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.bus_break_expenses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "owners manage break expenses" ON public.bus_break_expenses;
CREATE POLICY "owners manage break expenses" ON public.bus_break_expenses
  FOR ALL TO authenticated
  USING (public.is_bus_owner(bus_id))
  WITH CHECK (public.is_bus_owner(bus_id));

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'bus_break_expenses'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.bus_break_expenses;
  END IF;
END;
$$;
