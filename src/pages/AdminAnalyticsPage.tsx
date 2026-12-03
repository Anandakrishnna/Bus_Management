import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import type { AppUsageStats } from '../types/database'

export function AdminAnalyticsPage() {
  const [stats, setStats] = useState<AppUsageStats | null>(null)
  const [loading, setLoading] = useState(true)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    async function load() {
      setLoading(true)
      const { data, error } = await supabase.rpc('get_app_usage_stats')
      if (cancelled) return
      if (error) {
        setErrorMsg(error.message)
      } else if (Array.isArray(data) && data[0]) {
        setStats(data[0] as AppUsageStats)
      }
      setLoading(false)
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [])

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-900 tracking-tight">
          Platform Usage Analytics
        </h1>
        <p className="text-sm text-slate-500">
          Aggregate non-financial counts only — no individual bus or owner financial data.
        </p>
      </div>

      {errorMsg && (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {errorMsg}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-24 rounded-lg bg-white border border-slate-200 animate-pulse" />
          ))}
        </div>
      ) : stats ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <MetricCard label="Total Users" value={stats.total_users} />
          <MetricCard label="Distinct Owners" value={stats.total_owners} />
          <MetricCard label="Distinct Managers" value={stats.total_managers} />
          <MetricCard label="Total Buses" value={stats.total_buses} />
          <MetricCard label="Sheets (7d)" value={stats.sheets_last_7_days} />
          <MetricCard label="Sheets (30d)" value={stats.sheets_last_30_days} />
          <MetricCard label="Active Users (30d)" value={stats.active_users_last_30_days} />
        </div>
      ) : null}
    </div>
  )
}

function MetricCard({ label, value }: { label: string; value: number }) {
  return (
    <div className="bg-white border border-slate-200 rounded-lg p-4">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className="text-2xl font-semibold text-slate-900 tabular-nums mt-1">{value}</p>
    </div>
  )
}
