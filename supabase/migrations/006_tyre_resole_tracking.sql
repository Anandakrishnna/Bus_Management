-- Track tyre purchase cost and individual resole (retread) event costs & dates
ALTER TABLE public.bus_tyres
  ADD COLUMN IF NOT EXISTS purchase_amount NUMERIC(10,2)
    CHECK (purchase_amount IS NULL OR purchase_amount >= 0);

ALTER TABLE public.bus_tyre_cases
  ADD COLUMN IF NOT EXISTS case_type TEXT NOT NULL DEFAULT 'initial'
    CHECK (case_type IN ('initial', 'resole')),
  ADD COLUMN IF NOT EXISTS amount NUMERIC(10,2) NOT NULL DEFAULT 0
    CHECK (amount >= 0);

-- Backfill historical retread cases (case_number > 1) as resole events
UPDATE public.bus_tyre_cases
SET case_type = 'resole'
WHERE case_number > 1 AND case_type = 'initial';

-- Speed up monthly financial queries filtering tyre cases and purchases by bus and date
CREATE INDEX IF NOT EXISTS idx_bus_tyre_cases_bus_date
  ON public.bus_tyre_cases (bus_id, event_date DESC);

CREATE INDEX IF NOT EXISTS idx_bus_tyres_bus_purchase_date
  ON public.bus_tyres (bus_id, purchase_date DESC);
