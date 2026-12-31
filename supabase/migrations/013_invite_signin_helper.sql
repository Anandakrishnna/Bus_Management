-- 013_invite_signin_helper.sql
-- Service-role-only helper used by the `invite-signin` Edge Function so an invited
-- co-owner or manager who does not yet have an account can sign in directly on
-- the Login screen using their invited email + owner-provided password/code.

CREATE OR REPLACE FUNCTION public.verify_bus_invite_for_signin(
  p_email TEXT,
  p_code TEXT
)
RETURNS TABLE (
  matched_count BIGINT,
  has_invited BOOLEAN,
  has_requested BOOLEAN,
  has_approved BOOLEAN,
  existing_user_id UUID,
  existing_has_password BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_email TEXT := lower(trim(COALESCE(p_email, '')));
  v_code TEXT := trim(COALESCE(p_code, ''));
  v_user_id UUID := NULL;
  v_enc_pw TEXT := NULL;
BEGIN
  IF v_email = '' OR v_code = '' THEN
    RETURN QUERY SELECT 0::BIGINT, FALSE, FALSE, FALSE, NULL::UUID, FALSE;
    RETURN;
  END IF;

  SELECT u.id, u.encrypted_password
  INTO v_user_id, v_enc_pw
  FROM auth.users u
  WHERE lower(u.email) = v_email
  LIMIT 1;

  RETURN QUERY
  SELECT
    count(*)::BIGINT AS matched_count,
    COALESCE(bool_or(bmi.status = 'invited'), FALSE) AS has_invited,
    COALESCE(bool_or(bmi.status = 'requested'), FALSE) AS has_requested,
    COALESCE(bool_or(bmi.status = 'approved'), FALSE) AS has_approved,
    v_user_id AS existing_user_id,
    (v_enc_pw IS NOT NULL AND v_enc_pw <> '') AS existing_has_password
  FROM public.bus_member_invites bmi
  WHERE lower(bmi.invited_email) = v_email
    AND bmi.status IN ('invited', 'requested', 'approved')
    AND bmi.invite_code_hash = extensions.crypt(v_code, bmi.invite_code_hash);
END;
$$;

REVOKE ALL ON FUNCTION public.verify_bus_invite_for_signin(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_bus_invite_for_signin(TEXT, TEXT) TO service_role;
