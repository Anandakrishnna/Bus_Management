-- 003_hardening.sql
-- Revoke anon/unneeded privileges on SECURITY DEFINER functions and index daily_sheets.created_by

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.is_bus_owner(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_bus_manager(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.create_bus_with_owner(TEXT, TEXT, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.add_bus_member(UUID, TEXT, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_app_usage_stats() FROM PUBLIC, anon;

CREATE INDEX IF NOT EXISTS idx_daily_sheets_created_by ON public.daily_sheets (created_by);
