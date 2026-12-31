import { useEffect, useState, type FormEvent } from 'react'
import { MailCheck } from 'lucide-react'
import { BrandMark } from '../components/BrandLogo'
import { useAuth } from '../contexts/AuthContext'
import { isSupabaseConfigured } from '../lib/supabase'

type AuthMode = 'signin' | 'signup' | 'verify-otp' | 'forgot'

export function LoginPage() {
  const { signIn, signUp, verifySignUpOtp, resendSignUpOtp, sendPasswordReset } = useAuth()
  const [mode, setMode] = useState<AuthMode>('signin')
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [otpCode, setOtpCode] = useState('')
  const [resendCooldown, setResendCooldown] = useState(0)
  const [submitting, setSubmitting] = useState(false)
  const [resending, setResending] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [infoMsg, setInfoMsg] = useState<string | null>(null)

  useEffect(() => {
    if (resendCooldown <= 0) return
    const timer = window.setTimeout(() => setResendCooldown((c) => c - 1), 1000)
    return () => window.clearTimeout(timer)
  }, [resendCooldown])

  const switchMode = (nextMode: AuthMode) => {
    setErrorMsg(null)
    setInfoMsg(null)
    setMode(nextMode)
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setErrorMsg(null)
    setInfoMsg(null)
    setSubmitting(true)

    try {
      if (mode === 'signin') {
        const { error } = await signIn(email, password)
        if (error) setErrorMsg(error)
      } else if (mode === 'signup') {
        if (!fullName.trim()) {
          setErrorMsg('Please enter your full name.')
          return
        }
        if (password.length < 6) {
          setErrorMsg('Password must be at least 6 characters.')
          return
        }
        const { error, needsEmailConfirmation } = await signUp(email, password, fullName)
        if (error) {
          setErrorMsg(error)
        } else if (needsEmailConfirmation) {
          setOtpCode('')
          setResendCooldown(30)
          setInfoMsg(`We sent a verification OTP to ${email.trim()}. Enter the code below.`)
          setMode('verify-otp')
        }
      } else if (mode === 'verify-otp') {
        const cleanedOtp = otpCode.replace(/\s+/g, '')
        if (cleanedOtp.length < 6) {
          setErrorMsg('Please enter the verification OTP sent to your email.')
          return
        }
        const { error } = await verifySignUpOtp(email, cleanedOtp)
        if (error) {
          setErrorMsg(error)
        }
      } else {
        const { error } = await sendPasswordReset(email)
        if (error) {
          setErrorMsg(error)
        } else {
          setInfoMsg('Password reset link sent. Please check your email.')
        }
      }
    } finally {
      setSubmitting(false)
    }
  }

  const handleResendOtp = async () => {
    if (resendCooldown > 0 || resending) return
    setErrorMsg(null)
    setInfoMsg(null)
    setResending(true)
    try {
      const { error } = await resendSignUpOtp(email)
      if (error) {
        setErrorMsg(error)
      } else {
        setResendCooldown(30)
        setInfoMsg(`A new OTP was sent to ${email.trim()}.`)
      }
    } finally {
      setResending(false)
    }
  }

  return (
    <div className="min-h-screen paper-stage flex flex-col justify-center px-4 py-12">
      <div className="relative z-10 mx-auto w-full max-w-md">
        <div className="flex items-center justify-between border-b border-[#e2e9e6] pb-4 mb-6">
          <div className="flex items-center gap-3">
            <BrandMark variant="dark" className="h-10 w-10 shrink-0" />
            <div>
              <h1 className="text-xl font-bold leading-none tracking-tight text-[#0d2621]">
                BusBase
              </h1>
              <p className="mt-1 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-[#60746d]">
                <span className="live-dot" aria-hidden="true" />
                Bus Operations &amp; Accounts
              </p>
            </div>
          </div>
          <span className="rounded-full bg-[#ebf1ee] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#0d2621]">
            Fleet Workspace
          </span>
        </div>

        <div className="bg-white border border-[#e2e9e6] rounded-xl shadow-sm p-6 sm:p-7">
          <p className="eyebrow mb-1.5">
            {mode === 'signin' && 'Account Access'}
            {mode === 'signup' && 'New Registration'}
            {mode === 'verify-otp' && 'Email Confirmation'}
            {mode === 'forgot' && 'Password Recovery'}
          </p>
          <h2 className="text-xl font-bold text-[#0d2621] leading-tight mb-1.5">
            {mode === 'signin' && 'Sign in to your account'}
            {mode === 'signup' && 'Create an owner or manager account'}
            {mode === 'verify-otp' && 'Verify your email OTP'}
            {mode === 'forgot' && 'Reset your password'}
          </h2>
          <p className="text-xs text-[#60746d] mb-5">
            {mode === 'signin' && 'Same live ledger across phone and laptop.'}
            {mode === 'signup' && 'Enter your name, email, and password to receive an email OTP.'}
            {mode === 'verify-otp' &&
              `Enter the verification code sent to ${email.trim() || 'your email'} to activate your account.`}
            {mode === 'forgot' && 'We will email you a password recovery link.'}
          </p>

          {!isSupabaseConfigured && (
            <div className="mb-4 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              Supabase environment variables are missing. Set <code>VITE_SUPABASE_URL</code> and{' '}
              <code>VITE_SUPABASE_PUBLISHABLE_KEY</code>.
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="mb-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
            >
              {errorMsg}
            </div>
          )}

          {infoMsg && (
            <div
              role="status"
              className="mb-4 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 flex items-start gap-2"
            >
              <MailCheck className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{infoMsg}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'signup' && (
              <div>
                <label htmlFor="full-name" className="block text-xs font-medium text-slate-700 mb-1">
                  Full name
                </label>
                <input
                  id="full-name"
                  type="text"
                  required
                  autoComplete="name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g. Rajesh Kumar"
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
                />
              </div>
            )}

            {mode !== 'verify-otp' && (
              <div>
                <label htmlFor="email" className="block text-xs font-medium text-slate-700 mb-1">
                  Email address
                </label>
                <input
                  id="email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="owner@example.com"
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
                />
              </div>
            )}

            {(mode === 'signin' || mode === 'signup') && (
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="password" className="block text-xs font-medium text-slate-700">
                    Password
                  </label>
                  {mode === 'signin' && (
                    <button
                      type="button"
                      onClick={() => switchMode('forgot')}
                      className="text-xs text-slate-600 hover:text-slate-900 underline cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <input
                  id="password"
                  type="password"
                  required
                  autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
                />
              </div>
            )}

            {mode === 'verify-otp' && (
              <div>
                <label htmlFor="otp-code" className="block text-xs font-medium text-slate-700 mb-1">
                  Email OTP code
                </label>
                <input
                  id="otp-code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  required
                  maxLength={8}
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                  placeholder="Enter OTP code"
                  className="w-full rounded-lg border border-[#cbd6d1] bg-white px-3 py-2.5 text-center text-lg font-semibold tracking-[0.25em] text-[#0d2621] tabular-nums placeholder:text-sm placeholder:font-normal placeholder:tracking-normal placeholder:text-[#8ca099] focus:border-[#0d2621] focus:outline-none"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || !isSupabaseConfigured}
              className="w-full rounded-md bg-slate-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer"
            >
              {submitting
                ? 'Please wait…'
                : mode === 'signin'
                  ? 'Sign in'
                  : mode === 'signup'
                    ? 'Register & send OTP'
                    : mode === 'verify-otp'
                      ? 'Verify OTP & activate account'
                      : 'Send reset link'}
            </button>

            {mode === 'signin' && (
              <p className="text-[11px] leading-relaxed text-[#60746d] text-center">
                Invited as a Co-Owner or Manager? Sign in here with the invited email and
                password/code set by the owner to send your approval request.
              </p>
            )}
          </form>

          {mode === 'verify-otp' && (
            <div className="mt-4 flex items-center justify-between text-xs">
              <button
                type="button"
                onClick={handleResendOtp}
                disabled={resendCooldown > 0 || resending}
                className="font-medium text-slate-900 underline disabled:opacity-50 disabled:no-underline cursor-pointer"
              >
                {resending
                  ? 'Sending…'
                  : resendCooldown > 0
                    ? `Resend OTP in ${resendCooldown}s`
                    : 'Resend OTP'}
              </button>
              <button
                type="button"
                onClick={() => switchMode('signup')}
                className="text-slate-600 hover:text-slate-900 underline cursor-pointer"
              >
                Edit email
              </button>
            </div>
          )}

          <div className="mt-5 pt-4 border-t border-slate-200 text-center text-xs text-slate-600">
            {mode === 'signin' ? (
              <>
                New to BusBase?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('signup')}
                  className="font-medium text-slate-900 underline cursor-pointer"
                >
                  Create an account
                </button>
              </>
            ) : (
              <>
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('signin')}
                  className="font-medium text-slate-900 underline cursor-pointer"
                >
                  Sign in
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
