import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import type { User } from '@supabase/supabase-js'
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  LogOut,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Users,
} from 'lucide-react'
import { isSupabaseConfigured, supabase } from '../lib/supabase'
import type { AdminMemberActivity, AdminOverviewStats, AppErrorLog } from '../types/database'
import { BrandMark } from '../components/BrandLogo'
import { ConfirmModal, StatCard, WarningBanner } from '../components/ui'

type AdminTab = 'errors' | 'members'
type ErrorFilter = 'open' | 'resolved' | 'all'
type MemberFilter = 'all' | '24h' | '7d' | 'never'

function formatTimestampIST(iso: string | null): string {
  if (!iso) return 'Never'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(d)
}

function isWithinHours(iso: string | null, hours: number): boolean {
  if (!iso) return false
  const ts = new Date(iso).getTime()
  if (Number.isNaN(ts)) return false
  return Date.now() - ts <= hours * 60 * 60 * 1000
}

export function AdminApp() {
  const [authLoading, setAuthLoading] = useState(true)
  const [user, setUser] = useState<User | null>(null)
  const [isAdmin, setIsAdmin] = useState(false)

  // Sign-in form
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [signingIn, setSigningIn] = useState(false)
  const [authError, setAuthError] = useState<string | null>(null)

  // Dashboard state
  const [tab, setTab] = useState<AdminTab>('errors')
  const [stats, setStats] = useState<AdminOverviewStats | null>(null)
  const [members, setMembers] = useState<AdminMemberActivity[]>([])
  const [errorLogs, setErrorLogs] = useState<AppErrorLog[]>([])
  const [loadingData, setLoadingData] = useState(false)
  const [dataError, setDataError] = useState<string | null>(null)

  // Filters
  const [errorFilter, setErrorFilter] = useState<ErrorFilter>('open')
  const [errorSearch, setErrorSearch] = useState('')
  const [memberFilter, setMemberFilter] = useState<MemberFilter>('all')
  const [memberSearch, setMemberSearch] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [confirmClearAllOpen, setConfirmClearAllOpen] = useState(false)
  const [clearingAll, setClearingAll] = useState(false)

  const checkSession = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setAuthLoading(false)
      return
    }
    try {
      const { data: claimsData, error: claimsErr } = await supabase.auth.getClaims()
      const sub = !claimsErr && claimsData?.claims?.sub ? String(claimsData.claims.sub) : null
      if (!sub) {
        setUser(null)
        setIsAdmin(false)
        return
      }
      const { data: userData } = await supabase.auth.getUser()
      const currentUser = userData.user ?? null
      setUser(currentUser)
      if (!currentUser) {
        setIsAdmin(false)
        return
      }
      const { data: adminRow } = await supabase
        .from('app_admins')
        .select('user_id')
        .eq('user_id', currentUser.id)
        .maybeSingle()
      setIsAdmin(Boolean(adminRow))
    } finally {
      setAuthLoading(false)
    }
  }, [])

  useEffect(() => {
    void checkSession()
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') {
        setUser(null)
        setIsAdmin(false)
        setStats(null)
        setMembers([])
        setErrorLogs([])
        return
      }
      window.setTimeout(() => {
        void checkSession()
      }, 0)
    })
    return () => subscription.unsubscribe()
  }, [checkSession])

  const loadAdminData = useCallback(async () => {
    if (!isAdmin) return
    setLoadingData(true)
    setDataError(null)
    try {
      const [statsRes, membersRes, logsRes] = await Promise.all([
        supabase.rpc('get_admin_overview_stats'),
        supabase.rpc('get_admin_member_activity'),
        supabase
          .from('app_error_logs')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(200),
      ])

      if (statsRes.error || membersRes.error || logsRes.error) {
        setDataError(
          statsRes.error?.message ||
            membersRes.error?.message ||
            logsRes.error?.message ||
            'Failed to load admin telemetry.'
        )
        return
      }

      if (Array.isArray(statsRes.data) && statsRes.data[0]) {
        setStats(statsRes.data[0] as AdminOverviewStats)
      }
      setMembers((membersRes.data ?? []) as AdminMemberActivity[])
      setErrorLogs((logsRes.data ?? []) as AppErrorLog[])
    } finally {
      setLoadingData(false)
    }
  }, [isAdmin])

  useEffect(() => {
    if (isAdmin) {
      void loadAdminData()
    }
  }, [isAdmin, loadAdminData])

  // Live Realtime updates when a user hits an error or signs up
  useEffect(() => {
    if (!isAdmin) return
    const channel = supabase
      .channel('admin-console-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'app_error_logs' },
        () => {
          void loadAdminData()
        }
      )
      .subscribe()

    return () => {
      void supabase.removeChannel(channel)
    }
  }, [isAdmin, loadAdminData])

  const handleSignIn = async (e: FormEvent) => {
    e.preventDefault()
    setAuthError(null)
    setSigningIn(true)
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      })
      if (error) {
        setAuthError(error.message)
        return
      }
      await checkSession()
    } finally {
      setSigningIn(false)
    }
  }

  const handleSignOut = async () => {
    await supabase.auth.signOut()
  }

  const handleToggleErrorStatus = async (log: AppErrorLog) => {
    if (!user) return
    setBusyId(log.id)
    try {
      const nextStatus = log.status === 'open' ? 'resolved' : 'open'
      const { error } = await supabase
        .from('app_error_logs')
        .update({
          status: nextStatus,
          resolved_at: nextStatus === 'resolved' ? new Date().toISOString() : null,
          resolved_by: nextStatus === 'resolved' ? user.id : null,
        })
        .eq('id', log.id)
      if (error) {
        setDataError(error.message)
        return
      }
      await loadAdminData()
    } finally {
      setBusyId(null)
    }
  }

  const handleDeleteError = async (logId: string) => {
    setBusyId(logId)
    try {
      const { error } = await supabase.from('app_error_logs').delete().eq('id', logId)
      if (error) {
        setDataError(error.message)
        return
      }
      await loadAdminData()
    } finally {
      setBusyId(null)
    }
  }

  const handleClearAllOpen = async () => {
    if (!user) return
    setClearingAll(true)
    try {
      const { error } = await supabase
        .from('app_error_logs')
        .update({
          status: 'resolved',
          resolved_at: new Date().toISOString(),
          resolved_by: user.id,
        })
        .eq('status', 'open')
      if (error) {
        setDataError(error.message)
        return
      }
      setConfirmClearAllOpen(false)
      await loadAdminData()
    } finally {
      setClearingAll(false)
    }
  }

  const filteredErrors = useMemo(() => {
    const q = errorSearch.trim().toLowerCase()
    return errorLogs.filter((log) => {
      if (errorFilter !== 'all' && log.status !== errorFilter) return false
      if (!q) return true
      return (
        (log.user_email ?? '').toLowerCase().includes(q) ||
        log.module.toLowerCase().includes(q) ||
        log.route.toLowerCase().includes(q) ||
        log.error_message.toLowerCase().includes(q)
      )
    })
  }, [errorFilter, errorLogs, errorSearch])

  const filteredMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase()
    return members.filter((m) => {
      if (memberFilter === '24h' && !isWithinHours(m.last_sign_in_at, 24)) return false
      if (memberFilter === '7d' && !isWithinHours(m.last_sign_in_at, 24 * 7)) return false
      if (memberFilter === 'never' && m.last_sign_in_at !== null) return false
      if (!q) return true
      return (
        (m.email ?? '').toLowerCase().includes(q) ||
        (m.full_name ?? '').toLowerCase().includes(q)
      )
    })
  }, [memberFilter, memberSearch, members])

  const openCount = useMemo(
    () => errorLogs.filter((l) => l.status === 'open').length,
    [errorLogs]
  )
  const resolvedCount = useMemo(
    () => errorLogs.filter((l) => l.status === 'resolved').length,
    [errorLogs]
  )

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f4f7f6]">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#cbd6d1] border-t-[#0d2621]" />
          <p className="text-xs font-medium text-[#60746d]">Verifying operator access…</p>
        </div>
      </div>
    )
  }

  if (!user) {
    return (
      <div className="min-h-screen paper-stage flex flex-col justify-center px-4 py-12">
        <div className="mx-auto w-full max-w-md space-y-6">
          <div className="flex items-center justify-between border-b border-[#e2e9e6] pb-4">
            <div className="flex items-center gap-3">
              <BrandMark variant="dark" className="h-10 w-10 shrink-0" />
              <div>
                <h1 className="text-xl font-bold leading-none text-[#0d2621]">BusBase Admin</h1>
                <p className="mt-1 text-[10px] font-semibold uppercase tracking-[0.1em] text-[#60746d]">
                  Private Operator Console
                </p>
              </div>
            </div>
            <span className="rounded-full bg-[#fef9e7] border border-[#f5da88] px-2.5 py-0.5 text-[10px] font-semibold uppercase text-[#9f6d0d]">
              Admin Only
            </span>
          </div>

          <div className="bg-white border border-[#e2e9e6] rounded-xl shadow-sm p-6 space-y-4">
            <div>
              <p className="eyebrow mb-1">Operator Authentication</p>
              <h2 className="text-lg font-bold text-[#0d2621]">Sign in to Admin Dashboard</h2>
              <p className="text-xs text-[#60746d] mt-0.5">
                Restricted strictly to whitelisted platform operators.
              </p>
            </div>

            {authError && <WarningBanner tone="error">{authError}</WarningBanner>}

            <form onSubmit={handleSignIn} className="space-y-3.5">
              <div>
                <label htmlFor="admin-email" className="block text-xs font-medium text-slate-700 mb-1">
                  Operator Email
                </label>
                <input
                  id="admin-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@busbase.in"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0d2621] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="admin-password" className="block text-xs font-medium text-slate-700 mb-1">
                  Password
                </label>
                <input
                  id="admin-password"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0d2621] focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={signingIn}
                className="w-full rounded-lg bg-[#0d2621] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#163830] disabled:opacity-50 cursor-pointer"
              >
                {signingIn ? 'Signing in…' : 'Sign in to Console'}
              </button>
            </form>
          </div>
        </div>
      </div>
    )
  }

  if (!isAdmin) {
    return (
      <div className="min-h-screen bg-[#f4f7f6] flex items-center justify-center px-4">
        <div className="max-w-md w-full bg-white border border-[#e2e9e6] rounded-xl p-6 shadow-sm space-y-4 text-center">
          <div className="mx-auto h-12 w-12 rounded-xl bg-[#fef2f2] text-[#b91c1c] flex items-center justify-center">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-[#0d2621]">Access Denied</h1>
            <p className="text-xs text-[#60746d] mt-1">
              Signed in as <strong>{user.email}</strong>, which is not a platform operator in{' '}
              <code>app_admins</code>. Normal users cannot access this dashboard.
            </p>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0d2621] px-4 py-2 text-xs font-semibold text-white hover:bg-[#163830] cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Sign out</span>
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-[#f4f7f6] text-[#0d2621]">
      {/* Dark Pine Operator Top Header */}
      <header className="bg-[#0d2621] text-white border-b border-[#183a32] sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <BrandMark variant="gold" className="h-9 w-9 shrink-0" />
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold leading-none text-white">
                  BusBase Operator Console
                </h1>
                <span className="rounded-full bg-[#1b463c] border border-[#2d5a4e] px-2 py-0.5 text-[10px] font-semibold uppercase text-[#f5cb57]">
                  Admin Only
                </span>
              </div>
              <p className="mt-1 flex items-center gap-1.5 text-[11px] text-[#90aba4]">
                <span className="live-dot" aria-hidden="true" />
                Live member login telemetry &amp; error support queue
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <span className="hidden sm:inline text-xs text-[#a8beb8]">{user.email}</span>
            <button
              type="button"
              onClick={loadAdminData}
              disabled={loadingData}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#163830] border border-[#285349] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#1e493f] disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingData ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/20 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        <WarningBanner tone="info">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
            Protected by <code>app_admins</code> RLS &amp; RPCs. Passwords, OTPs, and private business
            financial totals are never exposed here.
          </span>
        </WarningBanner>

        {dataError && <WarningBanner tone="error">{dataError}</WarningBanner>}

        {/* Overview KPIs */}
        {stats && (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3.5">
            <StatCard
              label="Total Members"
              value={stats.total_users}
              subtext={`${stats.total_owners} owners · ${stats.total_managers} mgrs`}
            />
            <StatCard
              label="Logged In (24h)"
              value={stats.logged_in_last_24h}
              subtext="Active in last 24 hrs"
              tone="positive"
            />
            <StatCard
              label="Logged In (7d)"
              value={stats.logged_in_last_7d}
              subtext={`${stats.logged_in_last_30d} in 30d`}
            />
            <StatCard label="Total Buses" value={stats.total_buses} subtext="Registered fleet" />
            <StatCard
              label="Sheets (7d / 30d)"
              value={`${stats.sheets_last_7_days} / ${stats.sheets_last_30_days}`}
              subtext="Daily logs submitted"
            />
            <StatCard
              label="Open Errors"
              value={stats.open_errors_count}
              subtext={`${stats.resolved_errors_count} cleared`}
              tone={stats.open_errors_count > 0 ? 'negative' : 'positive'}
            />
          </div>
        )}

        {/* Section Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e2e9e6]">
          <div className="flex gap-6">
            <button
              type="button"
              onClick={() => setTab('errors')}
              className={`pb-3 text-sm font-semibold border-b-2 transition-colors cursor-pointer flex items-center gap-2 ${
                tab === 'errors'
                  ? 'border-[#0d2621] text-[#0d2621]'
                  : 'border-transparent text-[#60746d] hover:text-[#0d2621]'
              }`}
            >
              <AlertTriangle className="h-4 w-4" />
              <span>Error &amp; Input Support Log</span>
              {openCount > 0 && (
                <span className="rounded-full bg-[#fef2f2] border border-[#fecaca] px-2 py-0.5 text-[11px] font-bold text-[#b91c1c]">
                  {openCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setTab('members')}
              className={`pb-3 text-sm font-semibold border-b-2 transition-colors cursor-pointer flex items-center gap-2 ${
                tab === 'members'
                  ? 'border-[#0d2621] text-[#0d2621]'
                  : 'border-transparent text-[#60746d] hover:text-[#0d2621]'
              }`}
            >
              <Users className="h-4 w-4" />
              <span>Members &amp; Logins ({members.length})</span>
            </button>
          </div>
        </div>

        {/* Tab 1: Error & Form-Failure Support Log */}
        {tab === 'errors' && (
          <div className="space-y-4">
            <div className="bg-white border border-[#e2e9e6] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    ['open', `Open (${openCount})`],
                    ['resolved', `Cleared (${resolvedCount})`],
                    ['all', `All (${errorLogs.length})`],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setErrorFilter(key)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold border transition-colors cursor-pointer ${
                      errorFilter === key
                        ? 'bg-[#0d2621] border-[#0d2621] text-white'
                        : 'bg-[#f4f7f6] border-[#e2e9e6] text-[#29423a] hover:border-[#0d2621]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="h-3.5 w-3.5 text-[#8ca099] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={errorSearch}
                    onChange={(e) => setErrorSearch(e.target.value)}
                    placeholder="Filter by email, module, or error…"
                    className="rounded-lg border border-[#cbd6d1] pl-8 pr-3 py-1.5 text-xs focus:border-[#0d2621] focus:outline-none w-64"
                  />
                </div>
                {openCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setConfirmClearAllOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#a7f3d0] bg-[#ecfdf5] px-3 py-1.5 text-xs font-semibold text-[#047857] hover:bg-[#d1fae5] cursor-pointer"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>Clear All Open</span>
                  </button>
                )}
              </div>
            </div>

            {filteredErrors.length === 0 ? (
              <div className="bg-white border border-dashed border-[#cbd6d1] rounded-xl p-10 text-center">
                <CheckCircle2 className="h-8 w-8 text-[#059669] mx-auto mb-2" />
                <p className="text-sm font-semibold text-[#0d2621]">
                  {errorFilter === 'open' ? 'No open errors right now' : 'No matching error logs'}
                </p>
                <p className="text-xs text-[#60746d] mt-1">
                  When a member hits a form validation error, save failure, or runtime crash, their non-sensitive input and error message will appear here automatically.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredErrors.map((log) => (
                  <div
                    key={log.id}
                    className="bg-white border border-[#e2e9e6] rounded-xl p-4 shadow-[0_1px_2px_rgba(13,38,33,0.03)] space-y-3"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                              log.status === 'open'
                                ? 'bg-[#fef2f2] border border-[#fecaca] text-[#b91c1c]'
                                : 'bg-[#ecfdf5] border border-[#a7f3d0] text-[#047857]'
                            }`}
                          >
                            {log.status === 'open' ? 'Open' : 'Cleared'}
                          </span>
                          <span className="rounded-md bg-[#ebf1ee] px-2 py-0.5 text-xs font-semibold text-[#0d2621]">
                            {log.module}
                          </span>
                          <code className="text-[11px] text-[#60746d]">{log.route}</code>
                        </div>
                        <p className="text-sm font-semibold text-[#b91c1c]">{log.error_message}</p>
                        <p className="text-xs text-[#60746d] flex flex-wrap items-center gap-2">
                          <span>Member: <strong>{log.user_email ?? 'Unknown'}</strong></span>
                          <span>·</span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3 w-3" />
                            {formatTimestampIST(log.created_at)}
                          </span>
                          {log.status === 'resolved' && log.resolved_at && (
                            <>
                              <span>·</span>
                              <span className="text-[#047857]">
                                Cleared {formatTimestampIST(log.resolved_at)}
                              </span>
                            </>
                          )}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={busyId === log.id}
                          onClick={() => handleToggleErrorStatus(log)}
                          className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold border cursor-pointer disabled:opacity-50 ${
                            log.status === 'open'
                              ? 'bg-[#0d2621] border-[#0d2621] text-white hover:bg-[#163830]'
                              : 'bg-[#f4f7f6] border-[#cbd6d1] text-[#29423a] hover:bg-[#ebf1ee]'
                          }`}
                        >
                          {log.status === 'open' ? (
                            <>
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              <span>Clear Error</span>
                            </>
                          ) : (
                            <>
                              <RotateCcw className="h-3.5 w-3.5" />
                              <span>Reopen</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          disabled={busyId === log.id}
                          onClick={() => handleDeleteError(log.id)}
                          aria-label="Delete error log"
                          className="p-1.5 rounded-lg border border-[#e2e9e6] text-[#60746d] hover:text-[#b91c1c] hover:bg-[#fef2f2] cursor-pointer disabled:opacity-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {log.submitted_input && Object.keys(log.submitted_input).length > 0 && (
                      <div className="rounded-lg bg-[#f4f7f6] border border-[#e2e9e6] p-3">
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-[#60746d] mb-1.5">
                          Submitted Input Snapshot (Safe Context)
                        </p>
                        <pre className="text-xs text-[#0d2621] overflow-x-auto whitespace-pre-wrap font-mono">
                          {JSON.stringify(log.submitted_input, null, 2)}
                        </pre>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Tab 2: Members & Login Activity */}
        {tab === 'members' && (
          <div className="space-y-4">
            <div className="bg-white border border-[#e2e9e6] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    ['all', 'All Members'],
                    ['24h', 'Logged in 24h'],
                    ['7d', 'Logged in 7d'],
                    ['never', 'Never signed in'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setMemberFilter(key)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold border transition-colors cursor-pointer ${
                      memberFilter === key
                        ? 'bg-[#0d2621] border-[#0d2621] text-white'
                        : 'bg-[#f4f7f6] border-[#e2e9e6] text-[#29423a] hover:border-[#0d2621]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="relative">
                <Search className="h-3.5 w-3.5 text-[#8ca099] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={memberSearch}
                  onChange={(e) => setMemberSearch(e.target.value)}
                  placeholder="Search member name or email…"
                  className="rounded-lg border border-[#cbd6d1] pl-8 pr-3 py-1.5 text-xs focus:border-[#0d2621] focus:outline-none w-64"
                />
              </div>
            </div>

            <div className="bg-white border border-[#e2e9e6] rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(13,38,33,0.03)]">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-[#e2e9e6] bg-[#f4f7f6] text-[11px] font-semibold uppercase tracking-wider text-[#60746d]">
                      <th className="py-3 px-4">Member</th>
                      <th className="py-3 px-4">Last Sign-In (IST)</th>
                      <th className="py-3 px-4">Fleet Access</th>
                      <th className="py-3 px-4 text-right">Sheets Logged</th>
                      <th className="py-3 px-4">Joined</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ebf1ee]">
                    {filteredMembers.map((m) => {
                      const onlineRecently = isWithinHours(m.last_sign_in_at, 24)
                      return (
                        <tr key={m.user_id} className="hover:bg-[#f4f7f6]/70">
                          <td className="py-3 px-4">
                            <p className="font-semibold text-[#0d2621]">
                              {m.full_name || 'Unnamed User'}
                            </p>
                            <p className="text-xs text-[#60746d]">{m.email}</p>
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                                onlineRecently
                                  ? 'bg-[#ecfdf5] text-[#047857]'
                                  : 'bg-[#f4f7f6] text-[#29423a]'
                              }`}
                            >
                              {onlineRecently && (
                                <Activity className="h-3 w-3 text-[#059669]" />
                              )}
                              {formatTimestampIST(m.last_sign_in_at)}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-xs text-[#29423a]">
                            {m.owned_buses_count} owned · {m.managed_buses_count} managed
                          </td>
                          <td className="py-3 px-4 text-right font-bold tabular-nums text-[#0d2621]">
                            {m.sheets_logged_count}
                          </td>
                          <td className="py-3 px-4 text-xs text-[#60746d] whitespace-nowrap">
                            {formatTimestampIST(m.created_at)}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </main>

      <ConfirmModal
        open={confirmClearAllOpen}
        title="Clear all open errors?"
        description={`Mark all ${openCount} open error logs as resolved/cleared?`}
        confirmLabel="Clear All"
        busy={clearingAll}
        onConfirm={handleClearAllOpen}
        onCancel={() => setConfirmClearAllOpen(false)}
      />
    </div>
  )
}
