import { useCallback, useEffect, useState } from 'react'
import { AlertTriangle, CheckCircle2, RefreshCw, ShieldCheck, Trash2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import type { AppErrorLog, AppUsageStats } from '../types/database'
import { StatCard, WarningBanner } from '../components/ui'

export function AdminAnalyticsPage() {
  const [stats, setStats] = useState<AppUsageStats | null>(null)
  const [errorLogs, setErrorLogs] = useState<AppErrorLog[]>([])
  const [showCleared, setShowCleared] = useState(false)
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [clearingAll, setClearingAll] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [toastMsg, setToastMsg] = useState<string | null>(null)

  const loadStats = useCallback(async () => {
    setLoading(true)
    setErrorMsg(null)
    try {
      const { data, error } = await supabase.rpc('get_app_usage_stats')
      if (error) {
        setErrorMsg(error.message)
      } else if (Array.isArray(data) && data[0]) {
        setStats(data[0] as AppUsageStats)
      }

      if (typeof supabase.from === 'function') {
        let logQuery = supabase
          .from('app_error_logs')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(50)

        if (!showCleared) {
          logQuery = logQuery.eq('status', 'open')
        }

        const { data: logsData, error: logsErr } = await logQuery
        if (!logsErr && Array.isArray(logsData)) {
          setErrorLogs(logsData as AppErrorLog[])
        }
      }
    } finally {
      setLoading(false)
    }
  }, [showCleared])

  useEffect(() => {
    void loadStats()
  }, [loadStats])

  const handleClearError = async (id: string) => {
    if (typeof supabase.from !== 'function') return
    setBusyId(id)
    setToastMsg(null)
    try {
      const { error } = await supabase
        .from('app_error_logs')
        .update({ status: 'cleared', cleared_at: new Date().toISOString() })
        .eq('id', id)
      if (error) {
        setErrorMsg(error.message)
        return
      }
      setToastMsg('Error marked as cleared.')
      await loadStats()
    } finally {
      setBusyId(null)
    }
  }

  const handleDeleteError = async (id: string) => {
    if (typeof supabase.from !== 'function') return
    setBusyId(id)
    setToastMsg(null)
    try {
      const { error } = await supabase.from('app_error_logs').delete().eq('id', id)
      if (error) {
        setErrorMsg(error.message)
        return
      }
      setToastMsg('Error log removed.')
      await loadStats()
    } finally {
      setBusyId(null)
    }
  }

  const handleClearAllOpen = async () => {
    if (typeof supabase.from !== 'function') return
    setClearingAll(true)
    setToastMsg(null)
    try {
      const { error } = await supabase
        .from('app_error_logs')
        .update({ status: 'cleared', cleared_at: new Date().toISOString() })
        .eq('status', 'open')
      if (error) {
        setErrorMsg(error.message)
        return
      }
      setToastMsg('All open errors cleared.')
      await loadStats()
    } finally {
      setClearingAll(false)
    }
  }

  const openCount = errorLogs.filter((l) => l.status === 'open').length

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 border-b border-[#e2e9e6] pb-4">
        <div>
          <p className="eyebrow mb-1">Operator Telemetry</p>
          <h1 className="text-2xl sm:text-[26px] font-bold text-[#0d2621] tracking-tight">
            Platform Usage Analytics
          </h1>
          <p className="text-xs text-[#60746d] mt-1">
            Aggregate member logins, fleet counts, and sanitized error diagnostics — private user inputs and bus financials are never exposed.
          </p>
        </div>
        <button
          type="button"
          onClick={loadStats}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      <WarningBanner tone="info">
        <span className="inline-flex items-center gap-1.5">
          <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
          Privacy-preserving operator view enforced by <code>get_app_usage_stats()</code> RPC &amp; sanitized error logs (no keystrokes, passwords, or bus financials).
        </span>
      </WarningBanner>

      {errorMsg && <WarningBanner tone="error">{errorMsg}</WarningBanner>}
      {toastMsg && <WarningBanner tone="success">{toastMsg}</WarningBanner>}

      {loading && !stats ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-24 rounded-xl bg-white border border-slate-200 animate-pulse" />
          ))}
        </div>
      ) : stats ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <StatCard
              label="Total Members"
              value={stats.total_users}
              subtext="Registered accounts"
            />
            <StatCard
              label="Members Logged In"
              value={stats.total_signed_in_users ?? 0}
              subtext="Have signed in at least once"
              tone="positive"
            />
            <StatCard
              label="Logged In (24h)"
              value={stats.signed_in_last_24h ?? 0}
              subtext="Signed in last 24 hours"
              tone="positive"
            />
            <StatCard
              label="Logged In (7d)"
              value={stats.signed_in_last_7d ?? 0}
              subtext="Signed in last 7 days"
            />
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
            <StatCard label="Distinct Owners" value={stats.total_owners} />
            <StatCard label="Distinct Managers" value={stats.total_managers} />
            <StatCard label="Total Buses" value={stats.total_buses} />
            <StatCard label="Sheets (Last 7d)" value={stats.sheets_last_7_days} />
            <StatCard label="Sheets (Last 30d)" value={stats.sheets_last_30_days} />
            <StatCard label="Active Users (30d)" value={stats.active_users_last_30_days} />
          </div>
        </div>
      ) : null}

      {/* Error Diagnostics Log */}
      <div className="bg-white border border-[#e2e9e6] rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(13,38,33,0.03)]">
        <div className="px-5 py-3.5 border-b border-[#e2e9e6] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-[#9f6d0d]" />
            <h2 className="text-sm font-bold text-[#0d2621]">
              Error Diagnostics Log ({openCount} open)
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-1.5 text-xs font-medium text-[#29423a] cursor-pointer">
              <input
                type="checkbox"
                checked={showCleared}
                onChange={(e) => setShowCleared(e.target.checked)}
                className="rounded border-slate-300 accent-[#0d2621]"
              />
              <span>Show cleared</span>
            </label>
            {openCount > 0 && (
              <button
                type="button"
                disabled={clearingAll}
                onClick={handleClearAllOpen}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0d2621] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#163830] disabled:opacity-50 cursor-pointer"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>{clearingAll ? 'Clearing…' : 'Clear All Open'}</span>
              </button>
            )}
          </div>
        </div>

        {errorLogs.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#60746d]">
            {showCleared
              ? 'No error logs recorded yet.'
              : 'No open errors — everything is running cleanly.'}
          </div>
        ) : (
          <div className="divide-y divide-[#ebf1ee]">
            {errorLogs.map((log) => (
              <div
                key={log.id}
                className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full ${
                        log.status === 'open'
                          ? 'bg-[#fef2f2] border border-[#fecaca] text-[#b91c1c]'
                          : 'bg-[#ecfdf5] border border-[#a7f3d0] text-[#047857]'
                      }`}
                    >
                      {log.status}
                    </span>
                    <span className="text-xs font-semibold text-[#0d2621]">{log.context}</span>
                    <span className="text-xs text-[#60746d] font-mono">{log.route}</span>
                    {log.error_code && (
                      <span className="text-[11px] px-1.5 py-0.5 rounded bg-[#ebf1ee] text-[#29423a] font-mono">
                        {log.error_code}
                      </span>
                    )}
                    <span className="text-[11px] text-[#60746d]">
                      {new Date(log.created_at).toLocaleString()}
                    </span>
                  </div>
                  <p className="text-xs text-[#29423a] break-words">{log.error_message}</p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {log.status === 'open' && (
                    <button
                      type="button"
                      disabled={busyId === log.id}
                      onClick={() => handleClearError(log.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#a7f3d0] bg-[#ecfdf5] px-2.5 py-1.5 text-xs font-semibold text-[#047857] hover:bg-[#d1fae5] disabled:opacity-50 cursor-pointer"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>Clear</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busyId === log.id}
                    onClick={() => handleDeleteError(log.id)}
                    aria-label="Delete error log"
                    className="p-1.5 rounded-lg text-[#60746d] hover:text-[#b91c1c] hover:bg-[#fef2f2] disabled:opacity-50 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
