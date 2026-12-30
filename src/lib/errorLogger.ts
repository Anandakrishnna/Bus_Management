import { isSupabaseConfigured, supabase } from './supabase'

const SENSITIVE_KEY_RE = /password|secret|token|otp|auth|key|cookie|credential|invite.?code/i

function sanitizeValue(value: unknown): unknown {
  if (value == null) return value
  if (typeof value === 'string') {
    return value.length > 300 ? `${value.slice(0, 300)}…` : value
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return value
  }
  if (Array.isArray(value)) {
    return value.slice(0, 25).map(sanitizeValue)
  }
  if (typeof value === 'object') {
    const clean: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_RE.test(k)) continue
      if (v === '' || v == null) continue
      clean[k] = sanitizeValue(v)
    }
    return clean
  }
  return String(value)
}

export interface LogAppErrorInput {
  module: string
  errorMessage: string
  route?: string
  submittedInput?: Record<string, unknown> | null
  userId?: string | null
  userEmail?: string | null
}

/**
 * Records client errors and non-sensitive form submission context to `public.app_error_logs`
 * so whitelisted app_admins can inspect and resolve issues. Never logs passwords, OTPs, or tokens.
 */
export async function logAppError(input: LogAppErrorInput): Promise<void> {
  try {
    if (!isSupabaseConfigured || typeof supabase?.from !== 'function') return

    const route =
      input.route ??
      (typeof window !== 'undefined' ? window.location.pathname + window.location.search : '/')

    // Do not log form inputs from auth screens
    if (/^\/(login|reset-password)/i.test(route)) return

    let userId = input.userId ?? null
    let userEmail = input.userEmail ?? null

    if (!userId && typeof supabase.auth?.getUser === 'function') {
      const { data } = await supabase.auth.getUser()
      userId = data?.user?.id ?? null
      userEmail = data?.user?.email ?? null
    }

    // RLS requires an authenticated user
    if (!userId) return

    const sanitized =
      input.submittedInput != null
        ? (sanitizeValue(input.submittedInput) as Record<string, unknown>)
        : null

    await supabase.from('app_error_logs').insert({
      user_id: userId,
      user_email: userEmail,
      route,
      module: input.module,
      error_message: input.errorMessage.slice(0, 1000),
      submitted_input:
        sanitized && Object.keys(sanitized).length > 0 ? sanitized : null,
    })
  } catch {
    // Telemetry must never disrupt the user's primary workflow
  }
}
