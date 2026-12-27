-- Expand get_app_usage_stats() with member sign-in metrics and add sanitized app_error_logs for admins

CREATE TABLE IF NOT EXISTS public.app_error_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  route TEXT NOT NULL DEFAULT '/',
  context TEXT NOT NULL DEFAULT 'runtime',
  error_code TEXT,
  error_message TEXT NOT NULL CHECK (length(error_message) <= 500),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'cleared')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  cleared_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_app_error_logs_status_created
  ON public.app_error_logs (status, created_at DESC);

ALTER TABLE public.app_error_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "authenticated users log sanitized errors" ON public.app_error_logs;
CREATE POLICY "authenticated users log sanitized errors" ON public.app_error_logs
  FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "app admins view error logs" ON public.app_error_logs;
CREATE POLICY "app admins view error logs" ON public.app_error_logs
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.app_admins WHERE user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS "app admins update error logs" ON public.app_error_logs;
CREATE POLICY "app admins update error logs" ON public.app_error_logs
  FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.app_admins WHERE user_id = (SELECT auth.uid())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.app_admins WHERE user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS "app admins delete error logs" ON public.app_error_logs;
CREATE POLICY "app admins delete error logs" ON public.app_error_logs
  FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.app_admins WHERE user_id = (SELECT auth.uid())
    )
  );

DROP FUNCTION IF EXISTS public.get_app_usage_stats();

CREATE OR REPLACE FUNCTION public.get_app_usage_stats()
RETURNS TABLE (
  total_users BIGINT,
  total_owners BIGINT,
  total_managers BIGINT,
  total_buses BIGINT,
  sheets_last_7_days BIGINT,
  sheets_last_30_days BIGINT,
  active_users_last_30_days BIGINT,
  total_signed_in_users BIGINT,
  signed_in_last_24h BIGINT,
  signed_in_last_7d BIGINT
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
    (SELECT COUNT(DISTINCT created_by) FROM public.daily_sheets WHERE created_at >= now() - INTERVAL '30 days'),
    (SELECT COUNT(*) FROM auth.users WHERE last_sign_in_at IS NOT NULL),
    (SELECT COUNT(*) FROM auth.users WHERE last_sign_in_at >= now() - INTERVAL '24 hours'),
    (SELECT COUNT(*) FROM auth.users WHERE last_sign_in_at >= now() - INTERVAL '7 days');
END;
$$;

REVOKE ALL ON FUNCTION public.get_app_usage_stats() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_app_usage_stats() FROM anon;
GRANT EXECUTE ON FUNCTION public.get_app_usage_stats() TO authenticated;
