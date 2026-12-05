import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Plus, Settings } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { supabase } from '../lib/supabase'
import { useRealtimeRefresh } from '../lib/useRealtimeRefresh'
import type {
  BusInsurance,
  BusTaxRecord,
  BusTyre,
  BusTyreCase,
  DailySheetComputed,
  MechanicalWork,
  NonMechanicalLabor,
} from '../types/database'
import { computeMechanicalTotal } from '../lib/businessModules'
import { isResoleCase } from '../lib/tyreLifecycle'
import {
  daysBetween,
  formatDisplayDate,
  formatINR,
  getCurrentMonthIST,
  getMonthDateBounds,
  getTodayIST,
} from '../lib/format'
import { buildMonthCalendar, formatMonthHeading } from '../lib/sheetCalendar'
import { MonthlySheetCalendar } from '../components/MonthlySheetCalendar'
import { WarningBanner } from '../components/ui'

export function BusDashboardPage() {
  const { busId } = useParams<{ busId: string }>()
  const { buses } = useAuth()
  const bus = buses.find((b) => b.id === busId)

  const currentMonthIST = getCurrentMonthIST()
  const [selectedMonth, setSelectedMonth] = useState(currentMonthIST)
  const [loading, setLoading] = useState(true)
  const [monthSheets, setMonthSheets] = useState<DailySheetComputed[]>([])
  const [monthMechanical, setMonthMechanical] = useState<MechanicalWork[]>([])
  const [monthLabor, setMonthLabor] = useState<NonMechanicalLabor[]>([])
  const [monthPaidTax, setMonthPaidTax] = useState<BusTaxRecord[]>([])
  const [monthInsurance, setMonthInsurance] = useState<BusInsurance[]>([])
  const [monthTyreCases, setMonthTyreCases] = useState<BusTyreCase[]>([])
  const [monthTyrePurchases, setMonthTyrePurchases] = useState<BusTyre[]>([])
  const [recentSheets, setRecentSheets] = useState<DailySheetComputed[]>([])
  const [latestInsurance, setLatestInsurance] = useState<BusInsurance | null>(null)

  const loadDashboard = useCallback(async () => {
    if (!busId) return
    setLoading(true)
    const { start, end } = getMonthDateBounds(selectedMonth)

    const [
      monthRes,
      mechRes,
      laborRes,
      paidTaxRes,
      monthInsRes,
      tyreCasesRes,
      tyrePurchasesRes,
      recentRes,
      insRes,
    ] = await Promise.all([
        supabase
          .from('daily_sheets_computed')
          .select('*')
          .eq('bus_id', busId)
          .gte('sheet_date', start)
          .lte('sheet_date', end),
        supabase
          .from('mechanical_works')
          .select('*')
          .eq('bus_id', busId)
          .gte('work_date', start)
          .lte('work_date', end),
        supabase
          .from('non_mechanical_labor')
          .select('*')
          .eq('bus_id', busId)
          .gte('work_date', start)
          .lte('work_date', end),
        supabase
          .from('bus_tax_records')
          .select('*')
          .eq('bus_id', busId)
          .eq('status', 'paid')
          .gte('paid_date', start)
          .lte('paid_date', end),
        supabase
          .from('bus_insurance')
          .select('*')
          .eq('bus_id', busId)
          .gte('start_date', start)
          .lte('start_date', end),
        supabase
          .from('bus_tyre_cases')
          .select('*')
          .eq('bus_id', busId)
          .gte('event_date', start)
          .lte('event_date', end),
        supabase
          .from('bus_tyres')
          .select('*')
          .eq('bus_id', busId)
          .gte('purchase_date', start)
          .lte('purchase_date', end),
        supabase
          .from('daily_sheets_computed')
          .select('*')
          .eq('bus_id', busId)
          .order('sheet_date', { ascending: false })
          .limit(5),
        supabase
          .from('bus_insurance')
          .select('*')
          .eq('bus_id', busId)
          .order('expiry_date', { ascending: false })
          .limit(1)
          .maybeSingle(),
      ])

    setMonthSheets((monthRes.data ?? []) as DailySheetComputed[])
    setMonthMechanical((mechRes.data ?? []) as MechanicalWork[])
    setMonthLabor((laborRes.data ?? []) as NonMechanicalLabor[])
    setMonthPaidTax((paidTaxRes.data ?? []) as BusTaxRecord[])
    setMonthInsurance((monthInsRes.data ?? []) as BusInsurance[])
    setMonthTyreCases((tyreCasesRes.data ?? []) as BusTyreCase[])
    setMonthTyrePurchases((tyrePurchasesRes.data ?? []) as BusTyre[])
    setRecentSheets((recentRes.data ?? []) as DailySheetComputed[])
    setLatestInsurance((insRes.data as BusInsurance | null) ?? null)
    setLoading(false)
  }, [busId, selectedMonth])

  useEffect(() => {
    void loadDashboard()
  }, [loadDashboard])

  useRealtimeRefresh(`dashboard-${busId ?? 'none'}`, Boolean(busId), loadDashboard)

  const today = getTodayIST()
  const round2 = (n: number) => Math.round((Number.isFinite(n) ? n : 0) * 100) / 100

  const totalBalance = useMemo(
    () => round2(monthSheets.reduce((sum, s) => sum + (Number(s.balance) || 0), 0)),
    [monthSheets]
  )
  const deductions = useMemo(() => {
    const mechanical = round2(
      monthMechanical.reduce(
        (sum, m) => sum + computeMechanicalTotal(Number(m.part_cost), Number(m.labor_cost)),
        0
      )
    )
    const labor = round2(monthLabor.reduce((sum, l) => sum + (Number(l.cost) || 0), 0))
    const tax = round2(monthPaidTax.reduce((sum, t) => sum + (Number(t.amount) || 0), 0))
    const insurance = round2(
      monthInsurance.reduce((sum, i) => sum + (Number(i.premium_amount) || 0), 0)
    )
    const tyreResoles = round2(
      monthTyreCases.reduce((sum, c) => sum + (isResoleCase(c) ? Number(c.amount) || 0 : 0), 0)
    )
    const tyrePurchases = round2(
      monthTyrePurchases.reduce((sum, t) => sum + (Number(t.purchase_amount) || 0), 0)
    )
    const tyres = round2(tyreResoles + tyrePurchases)
    const total = round2(mechanical + labor + tax + insurance + tyres)
    return { mechanical, labor, tax, insurance, tyres, total }
  }, [monthInsurance, monthLabor, monthMechanical, monthPaidTax, monthTyreCases, monthTyrePurchases])

  const netBalance = round2(totalBalance - deductions.total)
  const calendarSummary = useMemo(
    () => buildMonthCalendar(selectedMonth, monthSheets, today),
    [monthSheets, selectedMonth, today]
  )
  const insuranceDiff = latestInsurance
    ? daysBetween(today, latestInsurance.expiry_date)
    : null
  const brakeDiff = bus?.brake_date ? daysBetween(today, bus.brake_date) : null

  return (
    <div className="space-y-3.5">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2.5 border-b border-[#c9c7b9] pb-2.5">
        <div>
          <p className="eyebrow mb-0.5">Bus Workspace</p>
          <div className="flex items-baseline gap-2.5">
            <h1 className="font-editorial text-2xl sm:text-[26px] text-[#252923] tracking-tight">
              {bus?.registration_number ?? 'Bus Dashboard'}
            </h1>
            {bus?.name && <span className="text-sm text-[#62655c]">{bus.name}</span>}
          </div>
          {(bus?.route || bus?.registration_year || bus?.brake_date) && (
            <p className="text-xs text-[#62655c] mt-0.5">
              {[
                bus?.route,
                bus?.registration_year ? `Reg. ${bus.registration_year}` : null,
                bus?.brake_date ? `Break Date: ${formatDisplayDate(bus.brake_date)}` : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          )}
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
          <div className="stat-band w-full grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#51584a]">
            <div className="px-3.5 py-2.5 sm:px-4 sm:py-3">
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#b2b5a8]">
                {selectedMonth === currentMonthIST
                  ? 'Total Balance'
                  : `${formatMonthHeading(selectedMonth)} Total`}
              </p>
              <p className="font-editorial text-xl sm:text-2xl tabular-nums text-[#eee9df] mt-0.5">
                {formatINR(totalBalance)}
              </p>
              <p className="text-[10px] text-[#b2b5a8] mt-0.5">
                After daily tyre &amp; sheet exp
              </p>
            </div>
            <div className="px-3.5 py-2.5 sm:px-4 sm:py-3 stat-band-cell">
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#b2b5a8]">
                Other Expenses Deducted
              </p>
              <p className="font-editorial text-xl sm:text-2xl tabular-nums text-[#d8c4b1] mt-0.5">
                {deductions.total > 0 ? `-${formatINR(deductions.total)}` : formatINR(0)}
              </p>
              <p className="text-[10px] text-[#b2b5a8] mt-0.5 truncate">
                Mech, tyre resole, labor, tax &amp; ins.
              </p>
            </div>
            <div className="px-3.5 py-2.5 sm:px-4 sm:py-3 stat-band-cell">
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#b2b5a8]">
                Net Balance (Profit)
              </p>
              <p
                className={`font-editorial text-xl sm:text-2xl tabular-nums mt-0.5 ${
                  netBalance < 0 ? 'text-[#d8c4b1]' : 'text-[#d8dccb]'
                }`}
              >
                {formatINR(netBalance)}
              </p>
              <p className="text-[10px] text-[#b2b5a8] mt-0.5">
                Profit after all deductions
              </p>
            </div>
            <div className="px-3.5 py-2.5 sm:px-4 sm:py-3 stat-band-cell">
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#b2b5a8]">
                Days Marked
              </p>
              <p className="font-editorial text-xl sm:text-2xl tabular-nums text-[#eee9df] mt-0.5">
                {calendarSummary.markedDays}
                <span className="text-xs text-[#b2b5a8] ml-1.5">
                  / {calendarSummary.daysInMonth}
                </span>
              </p>
              <p className="text-[10px] text-[#b2b5a8] mt-0.5">
                {calendarSummary.isMonthEnded
                  ? `${calendarSummary.notRunDays} bus did not run`
                  : `${calendarSummary.unmarkedPastDays} unmarked past`}
              </p>
            </div>
          </div>

          {busId && (
            <MonthlySheetCalendar
              busId={busId}
              yearMonth={selectedMonth}
              sheets={monthSheets}
              canSwitchMonth
              onChangeMonth={setSelectedMonth}
            />
          )}

          {/* Needs Attention (Insurance & Annual Break Date alerts) */}
          {((insuranceDiff !== null && insuranceDiff <= 30) ||
            (brakeDiff !== null && brakeDiff <= 30)) && (
            <div className="space-y-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Needs Attention
              </h2>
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
              {brakeDiff !== null && brakeDiff <= 30 && (
                <WarningBanner
                  tone={brakeDiff < 0 ? 'error' : 'warning'}
                  action={
                    <Link
                      to={`/buses/${busId}/settings`}
                      className="text-xs font-semibold underline"
                    >
                      Update Break Date
                    </Link>
                  }
                >
                  {brakeDiff < 0
                    ? `Annual Break date expired on ${formatDisplayDate(bus!.brake_date!)}.`
                    : brakeDiff === 0
                      ? 'Annual Break date is due today.'
                      : `Annual Break date due in ${brakeDiff} days (${formatDisplayDate(bus!.brake_date!)}).`}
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
                      <p className="text-[11px] text-slate-500">Balance</p>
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
