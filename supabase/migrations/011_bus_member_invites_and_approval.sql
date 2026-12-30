-- 011_bus_member_invites_and_approval.sql
-- Verified 3-step Co-Owner & Manager invite + approval workflow:
-- 1. Main owner creates invite with email, role ('owner' | 'manager'), and secret code/password.
-- 2. Invited co-owner/manager enters the same email & code/password to request access.
-- 3. Main owner reviews and accepts/declines the request before membership is granted.

CREATE TABLE IF NOT EXISTS public.bus_member_invites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bus_id UUID NOT NULL REFERENCES public.buses(id) ON DELETE CASCADE,
  invited_email TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('owner', 'manager')),
  invite_code_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'invited' CHECK (status IN ('invited', 'requested', 'approved', 'rejected', 'cancelled')),
  invited_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  requested_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  requested_at TIMESTAMPTZ,
  reviewed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- At most one active ('invited' or 'requested') invite per bus + lowercased email
CREATE UNIQUE INDEX IF NOT EXISTS bus_member_invites_active_unique_idx
  ON public.bus_member_invites (bus_id, lower(invited_email))
  WHERE status IN ('invited', 'requested');

CREATE INDEX IF NOT EXISTS bus_member_invites_bus_status_idx
  ON public.bus_member_invites (bus_id, status);

CREATE INDEX IF NOT EXISTS bus_member_invites_email_status_idx
  ON public.bus_member_invites (lower(invited_email), status);

ALTER TABLE public.bus_member_invites ENABLE ROW LEVEL SECURITY;

-- Owners can see invites for their buses (for live realtime notifications and management)
DROP POLICY IF EXISTS "bus_member_invites_select" ON public.bus_member_invites;
CREATE POLICY "bus_member_invites_select"
  ON public.bus_member_invites FOR SELECT
  TO authenticated
  USING (
    public.is_bus_owner(bus_id)
    OR requested_by = (select auth.uid())
  );

DROP POLICY IF EXISTS "bus_member_invites_delete" ON public.bus_member_invites;
CREATE POLICY "bus_member_invites_delete"
  ON public.bus_member_invites FOR DELETE
  TO authenticated
  USING (public.is_bus_owner(bus_id));

-- Publish to Supabase Realtime so owners & invitees get instant updates
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'bus_member_invites'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.bus_member_invites;
  END IF;
END
$$;

-- 1. Main owner creates or refreshes an invite with email, role, and password/code
CREATE OR REPLACE FUNCTION public.create_bus_member_invite(
  p_bus_id UUID,
  p_email TEXT,
  p_role TEXT,
  p_code TEXT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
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
      SELECT 1 FROM public.bus_owners WHERE bus_id = p_bus_id AND user_id = v_existing_user_id
    ) THEN
      RAISE EXCEPTION 'This user already has co-owner access to this bus';
    END IF;

    IF p_role = 'manager' AND EXISTS (
      SELECT 1 FROM public.bus_managers WHERE bus_id = p_bus_id AND user_id = v_existing_user_id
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

-- 2. Invited co-owner or manager enters email & password/code to send an approval request to the owner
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
SET search_path = public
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

  -- Check if any matching active invite already awaits approval or matches code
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

-- 3. Main owner reviews (accepts or declines) a requested member invite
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
  v_bus_created_by UUID;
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

  SELECT created_by INTO v_bus_created_by
  FROM public.buses
  WHERE id = v_invite.bus_id;

  IF NOT public.is_bus_owner(v_invite.bus_id) THEN
    RAISE EXCEPTION 'Only the bus owner can review access requests';
  END IF;

  IF v_bus_created_by IS DISTINCT FROM v_caller_id AND v_invite.invited_by IS DISTINCT FROM v_caller_id THEN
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
      INSERT INTO public.bus_owners (bus_id, user_id, added_by)
      VALUES (v_invite.bus_id, v_invite.requested_by, v_caller_id)
      ON CONFLICT (bus_id, user_id) DO NOTHING;
    ELSE
      INSERT INTO public.bus_managers (bus_id, user_id, added_by)
      VALUES (v_invite.bus_id, v_invite.requested_by, v_caller_id)
      ON CONFLICT (bus_id, user_id) DO NOTHING;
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

-- 4. Owner cancels/deletes an invite or pending request
CREATE OR REPLACE FUNCTION public.cancel_bus_member_invite(p_invite_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id UUID := auth.uid();
  v_bus_id UUID;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT bus_id INTO v_bus_id
  FROM public.bus_member_invites
  WHERE id = p_invite_id;

  IF v_bus_id IS NULL THEN
    RAISE EXCEPTION 'Invite not found';
  END IF;

  IF NOT public.is_bus_owner(v_bus_id) THEN
    RAISE EXCEPTION 'Only bus owners can cancel invites';
  END IF;

  DELETE FROM public.bus_member_invites WHERE id = p_invite_id;
END;
$$;

REVOKE ALL ON FUNCTION public.cancel_bus_member_invite(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_bus_member_invite(UUID) TO authenticated;

-- 5. Safe list RPC for BusSettingsPage (never returns invite_code_hash)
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
  v_bus_created_by UUID;
BEGIN
  IF v_caller_id IS NULL OR NOT public.is_bus_owner(p_bus_id) THEN
    RAISE EXCEPTION 'Only bus owners can view member invites';
  END IF;

  SELECT b.created_by INTO v_bus_created_by
  FROM public.buses b
  WHERE b.id = p_bus_id;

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
    (v_bus_created_by = v_caller_id OR bmi.invited_by = v_caller_id) AS can_review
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

-- 6. Safe RPC for invitees to see their submitted access requests on My Buses
CREATE OR REPLACE FUNCTION public.get_my_bus_access_requests()
RETURNS TABLE (
  id UUID,
  bus_id UUID,
  registration_number TEXT,
  bus_name TEXT,
  role TEXT,
  status TEXT,
  requested_at TIMESTAMPTZ,
  reviewed_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id UUID := auth.uid();
  v_caller_email TEXT;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT lower(email) INTO v_caller_email
  FROM auth.users
  WHERE id = v_caller_id;

  RETURN QUERY
  SELECT
    bmi.id,
    bmi.bus_id,
    b.registration_number,
    b.name AS bus_name,
    bmi.role,
    bmi.status,
    bmi.requested_at,
    bmi.reviewed_at
  FROM public.bus_member_invites bmi
  JOIN public.buses b ON b.id = bmi.bus_id
  WHERE bmi.requested_by = v_caller_id
    AND bmi.status IN ('requested', 'rejected')
  ORDER BY COALESCE(bmi.requested_at, bmi.created_at) DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_bus_access_requests() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_bus_access_requests() TO authenticated;

-- 7. Pending request counts per owned bus (for badges on My Buses / Dashboard)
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
  JOIN public.buses b ON b.id = bmi.bus_id
  WHERE bmi.status = 'requested'
    AND public.is_bus_owner(bmi.bus_id)
    AND (b.created_by = v_caller_id OR bmi.invited_by = v_caller_id)
  GROUP BY bmi.bus_id;
END;
$$;

REVOKE ALL ON FUNCTION public.get_pending_owner_access_request_counts() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_pending_owner_access_request_counts() TO authenticated;
