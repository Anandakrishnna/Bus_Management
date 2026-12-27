-- Fix PL/pgSQL RETURNS TABLE(user_id ...) variable shadowing in get_admin_member_activity()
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
  IF NOT EXISTS (SELECT 1 FROM public.app_admins aa WHERE aa.user_id = auth.uid()) THEN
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
