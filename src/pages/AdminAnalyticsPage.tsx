import { useCallback, useEffect, useState } from 'react'
import { RefreshCw, ShieldCheck } from 'lucide-react'
import { supabase } from '../lib/supabase'
import type { AppUsageStats } from '../types/database'
import { StatCard, WarningBanner } from '../components/ui'

export function AdminAnalyticsPage() {
  const [stats, setStats] = useState<AppUsageStats | null>(null)
  const [loading, setLoading] = useState(true)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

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
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadStats()
  }, [loadStats])

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 border-b border-[#e2e9e6] pb-4">
        <div>
          <p className="eyebrow mb-1">Operator Telemetry</p>
          <h1 className="text-2xl sm:text-[26px] font-bold text-[#0d2621] tracking-tight">
            Platform Usage Analytics
          </h1>
          <p className="text-xs text-[#60746d] mt-1">
            Aggregate non-financial counts only — owner financial data is never exposed here.
          </p>
        </div>
        <button
          type="button"
          onClick={loadStats}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      <WarningBanner tone="info">
        <span className="inline-flex items-center gap-1.5">
          <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
          Privacy-preserving operator view enforced by <code>get_app_usage_stats()</code> RPC.
        </span>
      </WarningBanner>

      {errorMsg && <WarningBanner tone="error">{errorMsg}</WarningBanner>}

      {loading && !stats ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-24 rounded-lg bg-white border border-slate-200 animate-pulse" />
          ))}
        </div>
      ) : stats ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <StatCard label="Total Users" value={stats.total_users} />
          <StatCard label="Distinct Owners" value={stats.total_owners} />
          <StatCard label="Distinct Managers" value={stats.total_managers} />
          <StatCard label="Total Buses" value={stats.total_buses} />
          <StatCard label="Sheets (Last 7d)" value={stats.sheets_last_7_days} />
          <StatCard label="Sheets (Last 30d)" value={stats.sheets_last_30_days} />
          <StatCard label="Active Users (30d)" value={stats.active_users_last_30_days} />
        </div>
      ) : null}
    </div>
  )
}
