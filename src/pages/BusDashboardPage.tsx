import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Plus, Settings } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { supabase } from '../lib/supabase'
import { useRealtimeRefresh } from '../lib/useRealtimeRefresh'
import type { BusInsurance, BusTaxRecord, DailySheetComputed } from '../types/database'
import {
  daysBetween,
  formatDisplayDate,
  formatINR,
  getCurrentMonthIST,
  getMonthDateBounds,
  getTodayIST,
} from '../lib/format'
import { WarningBanner } from '../components/ui'

export function BusDashboardPage() {
  const { busId } = useParams<{ busId: string }>()
  const { buses } = useAuth()
  const bus = buses.find((b) => b.id === busId)

  const [loading, setLoading] = useState(true)
  const [monthSheets, setMonthSheets] = useState<DailySheetComputed[]>([])
  const [recentSheets, setRecentSheets] = useState<DailySheetComputed[]>([])
  const [pendingTaxes, setPendingTaxes] = useState<BusTaxRecord[]>([])
  const [latestInsurance, setLatestInsurance] = useState<BusInsurance | null>(null)

  const loadDashboard = useCallback(async () => {
    if (!busId) return
    setLoading(true)
    const { start, end } = getMonthDateBounds(getCurrentMonthIST())

    const [monthRes, recentRes, taxRes, insRes] = await Promise.all([
      supabase
        .from('daily_sheets_computed')
        .select('*')
        .eq('bus_id', busId)
        .gte('sheet_date', start)
        .lte('sheet_date', end),
      supabase
        .from('daily_sheets_computed')
        .select('*')
        .eq('bus_id', busId)
        .order('sheet_date', { ascending: false })
        .limit(5),
      supabase
        .from('bus_tax_records')
        .select('*')
        .eq('bus_id', busId)
        .eq('status', 'pending')
        .order('due_date', { ascending: true }),
      supabase
        .from('bus_insurance')
        .select('*')
        .eq('bus_id', busId)
        .order('expiry_date', { ascending: false })
        .limit(1)
        .maybeSingle(),
    ])

    setMonthSheets((monthRes.data ?? []) as DailySheetComputed[])
    setRecentSheets((recentRes.data ?? []) as DailySheetComputed[])
    setPendingTaxes((taxRes.data ?? []) as BusTaxRecord[])
    setLatestInsurance((insRes.data as BusInsurance | null) ?? null)
    setLoading(false)
  }, [busId])

  useEffect(() => {
    void loadDashboard()
  }, [loadDashboard])

  useRealtimeRefresh(`dashboard-${busId ?? 'none'}`, Boolean(busId), loadDashboard)

  const monthStats = useMemo(() => {
    return monthSheets.reduce(
      (acc, s) => {
        acc.collection += Number(s.collection) || 0
        acc.expense += Number(s.expense) || 0
        acc.balance += Number(s.balance) || 0
        return acc
      },
      { collection: 0, expense: 0, balance: 0 }
    )
  }, [monthSheets])

  const today = getTodayIST()
  const attentionTaxes = pendingTaxes.filter((t) => daysBetween(today, t.due_date) <= 30)
  const insuranceDiff = latestInsurance
    ? daysBetween(today, latestInsurance.expiry_date)
    : null

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 border-b border-[#c9c7b9] pb-4">
        <div>
          <p className="eyebrow mb-1">Bus Workspace</p>
          <div className="flex items-baseline gap-2.5">
            <h1 className="font-editorial text-3xl text-[#252923] tracking-tight">
              {bus?.registration_number ?? 'Bus Dashboard'}
            </h1>
            {bus?.name && <span className="text-sm text-[#62655c]">{bus.name}</span>}
          </div>
          {bus?.route && <p className="text-xs text-[#62655c] mt-0.5">{bus.route}</p>}
        </div>

        <div className="flex items-center gap-2">
          <Link
            to={`/buses/${busId}/settings`}
            className="inline-flex items-center gap-1.5 border border-[#c9c7b9] bg-[#f7f4ec] px-3 py-2 text-xs font-medium text-[#252923] hover:bg-[#dedfd2]"
          >
            <Settings className="h-3.5 w-3.5" />
            <span>Bus & Team</span>
          </Link>
          <Link
            to={`/buses/${busId}/sheets/new`}
            className="inline-flex items-center gap-1.5 bg-[#252923] px-4 py-2 text-xs font-medium text-[#eee9df] hover:bg-[#414c38]"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Enter Today&apos;s Sheet</span>
          </Link>
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-24 bg-[#f7f4ec] border border-[#c9c7b9] animate-pulse" />
          ))}
        </div>
      ) : (
        <>
          <div className="stat-band grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#51584a]">
            <div className="p-4 sm:p-5">
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#b2b5a8]">
                This Month Collection
              </p>
              <p className="font-editorial text-2xl sm:text-3xl tabular-nums text-[#eee9df] mt-1.5">
                {formatINR(monthStats.collection)}
              </p>
            </div>
            <div className="p-4 sm:p-5 stat-band-cell">
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#b2b5a8]">
                This Month Expense
              </p>
              <p className="font-editorial text-2xl sm:text-3xl tabular-nums text-[#eee9df] mt-1.5">
                {formatINR(monthStats.expense)}
              </p>
            </div>
            <div className="p-4 sm:p-5 stat-band-cell">
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#b2b5a8]">
                This Month Balance
              </p>
              <p
                className={`font-editorial text-2xl sm:text-3xl tabular-nums mt-1.5 ${
                  monthStats.balance < 0 ? 'text-[#d8c4b1]' : 'text-[#d8dccb]'
                }`}
              >
                {formatINR(monthStats.balance)}
              </p>
            </div>
            <div className="p-4 sm:p-5 stat-band-cell">
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#b2b5a8]">
                Days Logged
              </p>
              <p className="font-editorial text-2xl sm:text-3xl tabular-nums text-[#eee9df] mt-1.5">
                {monthSheets.length}
              </p>
            </div>
          </div>

          {/* Needs Attention */}
          {(attentionTaxes.length > 0 || (insuranceDiff !== null && insuranceDiff <= 30)) && (
            <div className="space-y-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Needs Attention
              </h2>
              {attentionTaxes.map((tax) => {
                const diff = daysBetween(today, tax.due_date)
                return (
                  <WarningBanner
                    key={tax.id}
                    tone={diff < 0 ? 'error' : 'warning'}
                    action={
                      <Link
                        to={`/buses/${busId}/tax`}
                        className="text-xs font-semibold underline"
                      >
                        Open Tax
                      </Link>
                    }
                  >
                    Quarterly Tax due {formatDisplayDate(tax.due_date)}{' '}
                    {diff < 0 ? `(overdue by ${Math.abs(diff)} days)` : `(in ${diff} days)`}.
                  </WarningBanner>
                )
              })}

              {insuranceDiff !== null && insuranceDiff <= 30 && (
                <WarningBanner
                  tone={insuranceDiff < 0 ? 'error' : 'warning'}
                  action={
                    <Link
                      to={`/buses/${busId}/insurance`}
                      className="text-xs font-semibold underline"
                    >
                      Open Insurance
                    </Link>
                  }
                >
                  {insuranceDiff < 0
                    ? `Insurance expired on ${formatDisplayDate(latestInsurance!.expiry_date)}.`
                    : insuranceDiff === 0
                      ? 'Insurance expires today.'
                      : `Insurance expires in ${insuranceDiff} days (${formatDisplayDate(latestInsurance!.expiry_date)}).`}
                </WarningBanner>
              )}
            </div>
          )}

          {/* Recent 5 Sheets */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">Recent Daily Sheets</h2>
              <Link
                to={`/buses/${busId}/sheets`}
                className="text-xs font-medium text-slate-600 hover:text-slate-900 underline"
              >
                View all sheets
              </Link>
            </div>
            {recentSheets.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                No sheets logged yet for this bus.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {recentSheets.map((s) => (
                  <Link
                    key={s.id}
                    to={`/buses/${busId}/sheets/${s.id}`}
                    className="px-4 py-3 flex items-center justify-between hover:bg-slate-50 text-sm"
                  >
                    <div>
                      <p className="font-medium text-slate-900">
                        {formatDisplayDate(s.sheet_date)}
                      </p>
                      <p className="text-xs text-slate-500">
                        {[s.driver_name, s.conductor_name].filter(Boolean).join(' · ') || 'No crew names'}
                      </p>
                    </div>
                    <div className="text-right tabular-nums">
                      <p
                        className={`font-semibold ${
                          Number(s.balance) < 0 ? 'text-red-700' : 'text-emerald-700'
                        }`}
                      >
                        {formatINR(Number(s.balance))}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Coll {formatINR(Number(s.collection))} · Exp {formatINR(Number(s.expense))}
                      </p>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  )
}
