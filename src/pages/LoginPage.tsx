import { useState, type FormEvent } from 'react'
import { Bus as BusIcon } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { isSupabaseConfigured } from '../lib/supabase'

type AuthMode = 'signin' | 'signup' | 'forgot'

export function LoginPage() {
  const { signIn, signUp, sendPasswordReset } = useAuth()
  const [mode, setMode] = useState<AuthMode>('signin')
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [infoMsg, setInfoMsg] = useState<string | null>(null)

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
        if (password.length < 6) {
          setErrorMsg('Password must be at least 6 characters.')
          return
        }
        const { error, needsEmailConfirmation } = await signUp(email, password, fullName)
        if (error) {
          setErrorMsg(error)
        } else if (needsEmailConfirmation) {
          setInfoMsg(
            'Account created! Check your email inbox and click the confirmation link before signing in.'
          )
          setMode('signin')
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

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center px-4 py-12">
      <div className="mx-auto w-full max-w-sm">
        <div className="flex items-center gap-2.5 mb-6 justify-center">
          <span className="h-9 w-9 rounded-lg bg-slate-900 text-white flex items-center justify-center">
            <BusIcon className="h-5 w-5" />
          </span>
          <div>
            <h1 className="text-lg font-semibold text-slate-900 leading-tight">Manager</h1>
            <p className="text-xs text-slate-500">Bus Operations & Accounts</p>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg shadow-xs p-6">
          <h2 className="text-base font-semibold text-slate-900 mb-1">
            {mode === 'signin' && 'Sign in to your account'}
            {mode === 'signup' && 'Create an owner or manager account'}
            {mode === 'forgot' && 'Reset your password'}
          </h2>
          <p className="text-xs text-slate-500 mb-5">
            {mode === 'signin' && 'Same live account across phone and laptop.'}
            {mode === 'signup' && 'Register first so bus owners can attach your account.'}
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
              className="mb-4 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800"
            >
              {infoMsg}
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
                  autoComplete="name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g. Rajesh Kumar"
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
                />
              </div>
            )}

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

            {mode !== 'forgot' && (
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="password" className="block text-xs font-medium text-slate-700">
                    Password
                  </label>
                  {mode === 'signin' && (
                    <button
                      type="button"
                      onClick={() => {
                        setErrorMsg(null)
                        setInfoMsg(null)
                        setMode('forgot')
                      }}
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
                    ? 'Create account'
                    : 'Send reset link'}
            </button>
          </form>

          <div className="mt-5 pt-4 border-t border-slate-200 text-center text-xs text-slate-600">
            {mode === 'signin' ? (
              <>
                New to Manager?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg(null)
                    setInfoMsg(null)
                    setMode('signup')
                  }}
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
                  onClick={() => {
                    setErrorMsg(null)
                    setInfoMsg(null)
                    setMode('signin')
                  }}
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
