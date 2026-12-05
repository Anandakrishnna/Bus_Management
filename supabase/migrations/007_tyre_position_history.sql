-- Track wheel/axle position changes over a physical tyre's lifetime
CREATE TABLE IF NOT EXISTS public.bus_tyre_positions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tyre_id UUID NOT NULL REFERENCES public.bus_tyres(id) ON DELETE CASCADE,
  bus_id UUID NOT NULL REFERENCES public.buses(id) ON DELETE CASCADE,
  position_label TEXT NOT NULL,
  changed_date DATE NOT NULL DEFAULT ((now() AT TIME ZONE 'Asia/Kolkata')::date),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_bus_tyre_positions_tyre_date
  ON public.bus_tyre_positions (tyre_id, changed_date ASC, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_bus_tyre_positions_bus_id
  ON public.bus_tyre_positions (bus_id);

ALTER TABLE public.bus_tyre_positions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "owners manage tyre positions" ON public.bus_tyre_positions
  FOR ALL TO authenticated
  USING (public.is_bus_owner(bus_id))
  WITH CHECK (public.is_bus_owner(bus_id));

-- Backfill initial position record for existing tyres
INSERT INTO public.bus_tyre_positions (tyre_id, bus_id, position_label, changed_date, notes)
SELECT
  t.id,
  t.bus_id,
  t.position_label,
  COALESCE(t.purchase_date, (t.created_at AT TIME ZONE 'Asia/Kolkata')::date),
  'Initial position'
FROM public.bus_tyres t
WHERE NOT EXISTS (
  SELECT 1 FROM public.bus_tyre_positions p WHERE p.tyre_id = t.id
);

-- Enable live sync for position changes
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'bus_tyre_positions'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.bus_tyre_positions;
  END IF;
END;
$$;
