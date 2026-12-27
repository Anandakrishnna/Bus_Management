import { isSupabaseConfigured, supabase } from './supabase'

const UUID_REGEX = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi
const EMAIL_REGEX = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi

let lastKey = ''
let lastTs = 0
let handlersInstalled = false

export function sanitizeRoute(pathname: string): string {
  return pathname.replace(UUID_REGEX, ':id').slice(0, 120) || '/'
}

export function sanitizeErrorMessage(msg: string): string {
  return msg
    .replace(EMAIL_REGEX, '[email]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 400)
}

/**
 * Records sanitized application/API errors for admin diagnostics.
 * Never logs keystrokes, form values, passwords, or private bus financials.
 */
export async function reportAppError(input: {
  context: string
  message: string
  code?: string | null
  route?: string
}): Promise<void> {
  if (!isSupabaseConfigured) return
  if (typeof supabase?.auth?.getUser !== 'function' || typeof supabase?.from !== 'function') {
    return
  }

  const safeMsg = sanitizeErrorMessage(input.message || 'Unknown error')
  const safeRoute = sanitizeRoute(
    input.route ?? (typeof window !== 'undefined' ? window.location.pathname : '/')
  )
  const key = `${input.context}:${safeRoute}:${safeMsg}`
  const now = Date.now()
  if (key === lastKey && now - lastTs < 5000) return
  lastKey = key
  lastTs = now

  try {
    const { data } = await supabase.auth.getUser()
    const userId = data?.user?.id
    if (!userId) return

    await supabase.from('app_error_logs').insert({
      user_id: userId,
      route: safeRoute,
      context: input.context.slice(0, 80),
      error_code: input.code ? String(input.code).slice(0, 40) : null,
      error_message: safeMsg,
    })
  } catch {
    // Error telemetry must never break user flows
  }
}

export function installGlobalErrorHandlers(): void {
  if (handlersInstalled || typeof window === 'undefined') return
  handlersInstalled = true

  window.addEventListener('error', (event) => {
    const msg = event.message || (event.error instanceof Error ? event.error.message : 'Script error')
    void reportAppError({
      context: 'window_error',
      message: msg,
    })
  })

  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason
    const msg =
      reason instanceof Error
        ? reason.message
        : typeof reason === 'string'
          ? reason
          : 'Unhandled promise rejection'
    void reportAppError({
      context: 'unhandled_rejection',
      message: msg,
    })
  })
}
