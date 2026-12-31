import { createClient } from 'npm:@supabase/supabase-js@^2'
import { corsHeaders } from 'npm:@supabase/supabase-js@^2/cors'

interface VerifyResult {
  matched_count: number
  has_invited: boolean
  has_requested: boolean
  has_approved: boolean
  existing_user_id: string | null
  existing_has_password: boolean
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const body = (await req.json().catch(() => ({}))) as {
      email?: string
      password?: string
    }

    const email = String(body.email ?? '').trim().toLowerCase()
    const password = String(body.password ?? '').trim()

    if (!email || !password) {
      return Response.json(
        { ok: false, action: 'invalid', error: 'Invalid login credentials' },
        { status: 200, headers: corsHeaders }
      )
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    if (!supabaseUrl || !serviceRoleKey) {
      return Response.json(
        { ok: false, action: 'error', error: 'Server auth configuration missing.' },
        { status: 500, headers: corsHeaders }
      )
    }

    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    })

    const { data, error: verifyErr } = await supabaseAdmin.rpc(
      'verify_bus_invite_for_signin',
      {
        p_email: email,
        p_code: password,
      }
    )

    if (verifyErr) {
      return Response.json(
        { ok: false, action: 'error', error: verifyErr.message },
        { status: 500, headers: corsHeaders }
      )
    }

    const row = (Array.isArray(data) ? data[0] : data) as VerifyResult | undefined
    if (!row || Number(row.matched_count) === 0) {
      return Response.json(
        { ok: false, action: 'invalid', error: 'Invalid login credentials' },
        { status: 200, headers: corsHeaders }
      )
    }

    if (row.existing_user_id && row.existing_has_password) {
      return Response.json(
        {
          ok: false,
          action: 'existing_account',
          error:
            'An account already exists for this email. Sign in with your own account password first (or click Forgot password?), then click Join Bus and enter this invite password/code.',
        },
        { status: 200, headers: corsHeaders }
      )
    }

    if (!row.existing_user_id) {
      const { error: createErr } = await supabaseAdmin.auth.admin.createUser({
        email,
        email_confirm: true,
        ...(password.length >= 6 ? { password } : {}),
        user_metadata: {
          full_name: email.split('@')[0],
          invited_signup: true,
        },
      })

      if (createErr) {
        return Response.json(
          { ok: false, action: 'error', error: createErr.message },
          { status: 400, headers: corsHeaders }
        )
      }
    }

    const { data: linkData, error: linkErr } = await supabaseAdmin.auth.admin.generateLink({
      type: 'magiclink',
      email,
    })

    const tokenHash = linkData?.properties?.hashed_token
    if (linkErr || !tokenHash) {
      return Response.json(
        { ok: false, action: 'error', error: linkErr?.message ?? 'Could not create invite session.' },
        { status: 500, headers: corsHeaders }
      )
    }

    return Response.json(
      {
        ok: true,
        action: 'verify_otp',
        token_hash: tokenHash,
        has_invited: Boolean(row.has_invited),
      },
      { status: 200, headers: corsHeaders }
    )
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected server error'
    return Response.json(
      { ok: false, action: 'error', error: message },
      { status: 500, headers: corsHeaders }
    )
  }
})
