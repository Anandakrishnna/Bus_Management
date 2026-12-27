-- Error & support telemetry logs (no passwords/OTPs/tokens stored)
CREATE TABLE IF NOT EXISTS public.app_error_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  user_email TEXT,
  route TEXT NOT NULL,
  module TEXT NOT NULL,
  error_message TEXT NOT NULL,
  submitted_input JSONB,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
  resolved_at TIMESTAMPTZ,
  resolved_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_app_error_logs_status_created
  ON public.app_error_logs (status, created_at DESC);

ALTER TABLE public.app_error_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "authenticated users insert own error logs" ON public.app_error_logs;
CREATE POLICY "authenticated users insert own error logs" ON public.app_error_logs
  FOR INSERT TO authenticated
  WITH CHECK (user_id IS NULL OR user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "admins manage error logs" ON public.app_error_logs;
CREATE POLICY "admins manage error logs" ON public.app_error_logs
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.app_admins WHERE user_id = (SELECT auth.uid())))
  WITH CHECK (EXISTS (SELECT 1 FROM public.app_admins WHERE user_id = (SELECT auth.uid())));

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'app_error_logs'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.app_error_logs;
  END IF;
END;
$$;

-- RPC: Expanded overview counts for standalone Admin Dashboard (app_admins only)
CREATE OR REPLACE FUNCTION public.get_admin_overview_stats()
RETURNS TABLE (
  total_users BIGINT,
  logged_in_last_24h BIGINT,
  logged_in_last_7d BIGINT,
  logged_in_last_30d BIGINT,
  total_owners BIGINT,
  total_managers BIGINT,
  total_buses BIGINT,
  sheets_last_7_days BIGINT,
  sheets_last_30_days BIGINT,
  open_errors_count BIGINT,
  resolved_errors_count BIGINT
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
    (SELECT COUNT(*) FROM auth.users WHERE last_sign_in_at >= now() - INTERVAL '24 hours'),
    (SELECT COUNT(*) FROM auth.users WHERE last_sign_in_at >= now() - INTERVAL '7 days'),
    (SELECT COUNT(*) FROM auth.users WHERE last_sign_in_at >= now() - INTERVAL '30 days'),
    (SELECT COUNT(DISTINCT owner_id) FROM public.bus_owners),
    (SELECT COUNT(DISTINCT manager_id) FROM public.bus_managers),
    (SELECT COUNT(*) FROM public.buses),
    (SELECT COUNT(*) FROM public.daily_sheets WHERE created_at >= now() - INTERVAL '7 days'),
    (SELECT COUNT(*) FROM public.daily_sheets WHERE created_at >= now() - INTERVAL '30 days'),
    (SELECT COUNT(*) FROM public.app_error_logs WHERE status = 'open'),
    (SELECT COUNT(*) FROM public.app_error_logs WHERE status = 'resolved');
END;
$$;

REVOKE ALL ON FUNCTION public.get_admin_overview_stats() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_admin_overview_stats() TO authenticated;

-- RPC: Member sign-in activity list for standalone Admin Dashboard (app_admins only)
CREATE OR REPLACE FUNCTION public.get_admin_member_activity()
RETURNS TABLE (
  user_id UUID,
  email TEXT,
  full_name TEXT,
  created_at TIMESTAMPTZ,
  last_sign_in_at TIMESTAMPTZ,
  owned_buses_count BIGINT,
  managed_buses_count BIGINT,
  sheets_logged_count BIGINT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.app_admins WHERE user_id = auth.uid()) THEN
    RAISE EXCEPTION 'not authorized';
  END IF;

  RETURN QUERY
  SELECT
    u.id AS user_id,
    u.email::TEXT AS email,
    p.full_name,
    u.created_at,
    u.last_sign_in_at,
    COALESCE((SELECT COUNT(*) FROM public.bus_owners bo WHERE bo.owner_id = u.id), 0) AS owned_buses_count,
    COALESCE((SELECT COUNT(*) FROM public.bus_managers bm WHERE bm.manager_id = u.id), 0) AS managed_buses_count,
    COALESCE((SELECT COUNT(*) FROM public.daily_sheets ds WHERE ds.created_by = u.id), 0) AS sheets_logged_count
  FROM auth.users u
  LEFT JOIN public.profiles p ON p.id = u.id
  ORDER BY COALESCE(u.last_sign_in_at, u.created_at) DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.get_admin_member_activity() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_admin_member_activity() TO authenticated;
