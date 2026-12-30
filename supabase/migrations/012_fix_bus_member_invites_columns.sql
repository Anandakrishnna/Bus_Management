-- 012_fix_bus_member_invites_columns.sql
-- Fix column references in bus_member_invites RPCs to match bus_owners(owner_id),
-- bus_managers(manager_id), and buses (without created_by; main owner = earliest bus_owners row).

CREATE OR REPLACE FUNCTION public.create_bus_member_invite(
  p_bus_id UUID,
  p_email TEXT,
  p_role TEXT,
  p_code TEXT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_caller_id UUID := auth.uid();
  v_caller_email TEXT;
  v_email TEXT := lower(trim(COALESCE(p_email, '')));
  v_code TEXT := trim(COALESCE(p_code, ''));
  v_existing_user_id UUID;
  v_invite_id UUID;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NOT public.is_bus_owner(p_bus_id) THEN
    RAISE EXCEPTION 'Only bus owners can invite members';
  END IF;

  IF v_email = '' OR position('@' IN v_email) = 0 THEN
    RAISE EXCEPTION 'Please enter a valid email address';
  END IF;

  IF p_role NOT IN ('owner', 'manager') THEN
    RAISE EXCEPTION 'Role must be owner or manager';
  END IF;

  IF char_length(v_code) < 4 THEN
    RAISE EXCEPTION 'Invite password/code must be at least 4 characters';
  END IF;

  SELECT lower(email) INTO v_caller_email
  FROM auth.users
  WHERE id = v_caller_id;

  IF v_caller_email = v_email THEN
    RAISE EXCEPTION 'You cannot invite your own account';
  END IF;

  SELECT id INTO v_existing_user_id
  FROM auth.users
  WHERE lower(email) = v_email
  LIMIT 1;

  IF v_existing_user_id IS NOT NULL THEN
    IF p_role = 'owner' AND EXISTS (
      SELECT 1 FROM public.bus_owners WHERE bus_id = p_bus_id AND owner_id = v_existing_user_id
    ) THEN
      RAISE EXCEPTION 'This user already has co-owner access to this bus';
    END IF;

    IF p_role = 'manager' AND EXISTS (
      SELECT 1 FROM public.bus_managers WHERE bus_id = p_bus_id AND manager_id = v_existing_user_id
    ) THEN
      RAISE EXCEPTION 'This user already has manager access to this bus';
    END IF;
  END IF;

  INSERT INTO public.bus_member_invites (
    bus_id,
    invited_email,
    role,
    invite_code_hash,
    status,
    invited_by,
    requested_by,
    requested_at,
    reviewed_by,
    reviewed_at,
    updated_at
  )
  VALUES (
    p_bus_id,
    v_email,
    p_role,
    extensions.crypt(v_code, extensions.gen_salt('bf')),
    'invited',
    v_caller_id,
    NULL,
    NULL,
    NULL,
    NULL,
    now()
  )
  ON CONFLICT (bus_id, lower(invited_email))
  WHERE status IN ('invited', 'requested')
  DO UPDATE SET
    role = EXCLUDED.role,
    invite_code_hash = EXCLUDED.invite_code_hash,
    status = 'invited',
    invited_by = EXCLUDED.invited_by,
    requested_by = NULL,
    requested_at = NULL,
    reviewed_by = NULL,
    reviewed_at = NULL,
    updated_at = now()
  RETURNING id INTO v_invite_id;

  RETURN v_invite_id;
END;
$$;

REVOKE ALL ON FUNCTION public.create_bus_member_invite(UUID, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_bus_member_invite(UUID, TEXT, TEXT, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.request_bus_member_access(
  p_email TEXT,
  p_code TEXT
)
RETURNS TABLE (
  invite_id UUID,
  bus_id UUID,
  registration_number TEXT,
  bus_name TEXT,
  role TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_caller_id UUID := auth.uid();
  v_caller_email TEXT;
  v_email TEXT := lower(trim(COALESCE(p_email, '')));
  v_code TEXT := trim(COALESCE(p_code, ''));
  v_matched_count INTEGER := 0;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF v_email = '' OR v_code = '' THEN
    RAISE EXCEPTION 'Email and invite password/code are required';
  END IF;

  SELECT lower(email) INTO v_caller_email
  FROM auth.users
  WHERE id = v_caller_id;

  IF v_caller_email IS NULL OR v_caller_email <> v_email THEN
    RAISE EXCEPTION 'Please enter the exact email address you signed in with (%)', COALESCE(v_caller_email, '');
  END IF;

  RETURN QUERY
  WITH matched AS (
    UPDATE public.bus_member_invites bmi
    SET
      status = 'requested',
      requested_by = v_caller_id,
      requested_at = now(),
      updated_at = now()
    WHERE lower(bmi.invited_email) = v_email
      AND bmi.status = 'invited'
      AND bmi.invite_code_hash = extensions.crypt(v_code, bmi.invite_code_hash)
    RETURNING bmi.id, bmi.bus_id, bmi.role
  )
  SELECT
    m.id AS invite_id,
    b.id AS bus_id,
    b.registration_number,
    b.name AS bus_name,
    m.role
  FROM matched m
  JOIN public.buses b ON b.id = m.bus_id;

  GET DIAGNOSTICS v_matched_count = ROW_COUNT;

  IF v_matched_count = 0 THEN
    IF EXISTS (
      SELECT 1
      FROM public.bus_member_invites bmi
      WHERE lower(bmi.invited_email) = v_email
        AND bmi.status = 'requested'
        AND bmi.invite_code_hash = extensions.crypt(v_code, bmi.invite_code_hash)
    ) THEN
      RAISE EXCEPTION 'Your request is already pending approval from the main owner';
    END IF;

    RAISE EXCEPTION 'No matching invite found for this email and password/code';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.request_bus_member_access(TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_bus_member_access(TEXT, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.review_bus_member_request(
  p_invite_id UUID,
  p_approve BOOLEAN
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id UUID := auth.uid();
  v_invite RECORD;
  v_main_owner_id UUID;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_invite
  FROM public.bus_member_invites
  WHERE id = p_invite_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invite request not found';
  END IF;

  IF NOT public.is_bus_owner(v_invite.bus_id) THEN
    RAISE EXCEPTION 'Only the bus owner can review access requests';
  END IF;

  SELECT bo.owner_id INTO v_main_owner_id
  FROM public.bus_owners bo
  WHERE bo.bus_id = v_invite.bus_id
  ORDER BY bo.created_at ASC
  LIMIT 1;

  IF v_main_owner_id IS DISTINCT FROM v_caller_id AND v_invite.invited_by IS DISTINCT FROM v_caller_id THEN
    RAISE EXCEPTION 'Only the main owner can accept or decline this request';
  END IF;

  IF v_invite.status <> 'requested' THEN
    RAISE EXCEPTION 'This invite has not been requested yet or was already reviewed';
  END IF;

  IF p_approve THEN
    IF v_invite.requested_by IS NULL THEN
      RAISE EXCEPTION 'Requesting user account not found';
    END IF;

    IF v_invite.role = 'owner' THEN
      INSERT INTO public.bus_owners (bus_id, owner_id)
      VALUES (v_invite.bus_id, v_invite.requested_by)
      ON CONFLICT (bus_id, owner_id) DO NOTHING;
    ELSE
      INSERT INTO public.bus_managers (bus_id, manager_id)
      VALUES (v_invite.bus_id, v_invite.requested_by)
      ON CONFLICT (bus_id, manager_id) DO NOTHING;
    END IF;

    UPDATE public.bus_member_invites
    SET
      status = 'approved',
      reviewed_by = v_caller_id,
      reviewed_at = now(),
      updated_at = now()
    WHERE id = p_invite_id;
  ELSE
    UPDATE public.bus_member_invites
    SET
      status = 'rejected',
      reviewed_by = v_caller_id,
      reviewed_at = now(),
      updated_at = now()
    WHERE id = p_invite_id;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.review_bus_member_request(UUID, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_bus_member_request(UUID, BOOLEAN) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_bus_member_invites(p_bus_id UUID)
RETURNS TABLE (
  id UUID,
  bus_id UUID,
  invited_email TEXT,
  role TEXT,
  status TEXT,
  invited_by UUID,
  requested_by UUID,
  requester_name TEXT,
  requested_at TIMESTAMPTZ,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ,
  can_review BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id UUID := auth.uid();
  v_main_owner_id UUID;
BEGIN
  IF v_caller_id IS NULL OR NOT public.is_bus_owner(p_bus_id) THEN
    RAISE EXCEPTION 'Only bus owners can view member invites';
  END IF;

  SELECT bo.owner_id INTO v_main_owner_id
  FROM public.bus_owners bo
  WHERE bo.bus_id = p_bus_id
  ORDER BY bo.created_at ASC
  LIMIT 1;

  RETURN QUERY
  SELECT
    bmi.id,
    bmi.bus_id,
    bmi.invited_email,
    bmi.role,
    bmi.status,
    bmi.invited_by,
    bmi.requested_by,
    COALESCE(NULLIF(trim(u.raw_user_meta_data->>'full_name'), ''), split_part(bmi.invited_email, '@', 1)) AS requester_name,
    bmi.requested_at,
    bmi.reviewed_at,
    bmi.created_at,
    (v_main_owner_id = v_caller_id OR bmi.invited_by = v_caller_id) AS can_review
  FROM public.bus_member_invites bmi
  LEFT JOIN auth.users u ON u.id = bmi.requested_by
  WHERE bmi.bus_id = p_bus_id
    AND bmi.status IN ('invited', 'requested')
  ORDER BY
    CASE WHEN bmi.status = 'requested' THEN 0 ELSE 1 END,
    COALESCE(bmi.requested_at, bmi.created_at) DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.get_bus_member_invites(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_bus_member_invites(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_pending_owner_access_request_counts()
RETURNS TABLE (
  bus_id UUID,
  pending_count BIGINT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id UUID := auth.uid();
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  RETURN QUERY
  SELECT
    bmi.bus_id,
    count(*) AS pending_count
  FROM public.bus_member_invites bmi
  WHERE bmi.status = 'requested'
    AND public.is_bus_owner(bmi.bus_id)
    AND (
      bmi.invited_by = v_caller_id
      OR v_caller_id = (
        SELECT bo.owner_id
        FROM public.bus_owners bo
        WHERE bo.bus_id = bmi.bus_id
        ORDER BY bo.created_at ASC
        LIMIT 1
      )
    )
  GROUP BY bmi.bus_id;
END;
$$;

REVOKE ALL ON FUNCTION public.get_pending_owner_access_request_counts() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_pending_owner_access_request_counts() TO authenticated;
