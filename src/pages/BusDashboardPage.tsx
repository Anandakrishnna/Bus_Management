import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  CalendarCheck2,
  CalendarClock,
  ClipboardList,
  Disc,
  IndianRupee,
  Plus,
  ReceiptIndianRupee,
  Settings,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
  Users,
  Wrench,
} from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { supabase } from '../lib/supabase'
import { useRealtimeRefresh } from '../lib/useRealtimeRefresh'
import type {
  BusBreakExpense,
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

function getGreeting(): string {
  const hour = new Date().getHours()
  if (hour < 12) return 'Good morning'
  if (hour < 17) return 'Good afternoon'
  return 'Good evening'
}

function Sparkline({
  values,
  stroke = '#0f766e',
}: {
  values: number[]
  stroke?: string
}) {
  const pts = values.length >= 2 ? values : [0, 3, 2, 5, 4, 7]
  const min = Math.min(...pts)
  const max = Math.max(...pts)
  const span = max - min || 1
  const width = 76
  const height = 28
  const coords = pts.map((v, idx) => {
    const x = (idx / (pts.length - 1)) * width
    const y = height - 4 - ((v - min) / span) * (height - 8)
    return `${x.toFixed(1)},${y.toFixed(1)}`
  })
  const d = `M ${coords.join(' L ')}`
  const areaD = `${d} L ${width},${height} L 0,${height} Z`

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true" className="shrink-0">
      <path d={areaD} fill={stroke} fillOpacity="0.12" />
      <path d={d} fill="none" stroke={stroke} strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export function BusDashboardPage() {
  const { busId } = useParams<{ busId: string }>()
  const { user, buses } = useAuth()
  const bus = buses.find((b) => b.id === busId)

  const displayName =
    (user?.user_metadata?.full_name as string | undefined)?.trim() ||
    user?.email?.split('@')[0] ||
    'Operator'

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
  const [monthBreakExpenses, setMonthBreakExpenses] = useState<BusBreakExpense[]>([])
  const [recentSheets, setRecentSheets] = useState<DailySheetComputed[]>([])
  const [latestInsurance, setLatestInsurance] = useState<BusInsurance | null>(null)
  const [pendingAccessRequests, setPendingAccessRequests] = useState(0)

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
      breakExpRes,
      recentRes,
      insRes,
      invitesRes,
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
        .from('bus_break_expenses')
        .select('*')
        .eq('bus_id', busId)
        .gte('expense_date', start)
        .lte('expense_date', end),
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
      supabase.rpc('get_pending_owner_access_request_counts'),
    ])

    setMonthSheets((monthRes.data ?? []) as DailySheetComputed[])
    setMonthMechanical((mechRes.data ?? []) as MechanicalWork[])
    setMonthLabor((laborRes.data ?? []) as NonMechanicalLabor[])
    setMonthPaidTax((paidTaxRes.data ?? []) as BusTaxRecord[])
    setMonthInsurance((monthInsRes.data ?? []) as BusInsurance[])
    setMonthTyreCases((tyreCasesRes.data ?? []) as BusTyreCase[])
    setMonthTyrePurchases((tyrePurchasesRes.data ?? []) as BusTyre[])
    setMonthBreakExpenses((breakExpRes.data ?? []) as BusBreakExpense[])
    setRecentSheets((recentRes.data ?? []) as DailySheetComputed[])
    setLatestInsurance((insRes.data as BusInsurance | null) ?? null)
    const pendingRow = ((invitesRes.data ?? []) as Array<{ bus_id: string; pending_count: number }>).find(
      (r) => String(r.bus_id) === busId
    )
    setPendingAccessRequests(Number(pendingRow?.pending_count ?? 0))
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
    const breakTotal = round2(
      monthBreakExpenses.reduce((sum, b) => sum + (Number(b.amount) || 0), 0)
    )
    const total = round2(mechanical + labor + tax + insurance + tyres + breakTotal)
    return { mechanical, labor, tax, insurance, tyres, breakTotal, total }
  }, [
    monthBreakExpenses,
    monthInsurance,
    monthLabor,
    monthMechanical,
    monthPaidTax,
    monthTyreCases,
    monthTyrePurchases,
  ])

  const netBalance = round2(totalBalance - deductions.total)
  const calendarSummary = useMemo(
    () => buildMonthCalendar(selectedMonth, monthSheets, today),
    [monthSheets, selectedMonth, today]
  )
  const insuranceDiff = latestInsurance ? daysBetween(today, latestInsurance.expiry_date) : null
  const brakeDiff = bus?.brake_date ? daysBetween(today, bus.brake_date) : null

  const dailyBalanceSeries = useMemo(() => {
    const sorted = [...monthSheets].sort((a, b) => a.sheet_date.localeCompare(b.sheet_date))
    return sorted.map((s) => ({
      day: s.sheet_date.slice(8),
      date: formatDisplayDate(s.sheet_date),
      balance: round2(Number(s.balance) || 0),
    }))
  }, [monthSheets])

  const sparklineValues = useMemo(
    () => dailyBalanceSeries.slice(-8).map((d) => d.balance),
    [dailyBalanceSeries]
  )

  const retentionPct = useMemo(() => {
    if (totalBalance <= 0) {
      return calendarSummary.daysInMonth > 0
        ? Math.round((calendarSummary.markedDays / calendarSummary.daysInMonth) * 100)
        : 0
    }
    return Math.max(0, Math.min(100, Math.round((netBalance / totalBalance) * 100)))
  }, [calendarSummary.daysInMonth, calendarSummary.markedDays, netBalance, totalBalance])

  const donutData = useMemo(() => {
    const retained = Math.max(0, retentionPct)
    const deducted = Math.max(0, 100 - retained)
    return [
      { name: 'Retained', value: retained || 0.001, color: '#0f766e' },
      { name: 'Deducted', value: deducted, color: '#dfb032' },
    ]
  }, [retentionPct])

  return (
    <div className="space-y-5">
      {/* Greeting & Quick Actions Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div>
          <p className="eyebrow mb-0.5">
            {bus?.registration_number ?? 'Bus Workspace'}
            {bus?.name ? ` · ${bus.name}` : ''}
          </p>
          <h1 className="text-2xl sm:text-[26px] font-bold text-[#0d2621] tracking-tight">
            {getGreeting()}, {displayName}
          </h1>
          <p className="text-xs text-[#60746d] mt-0.5">
            {[
              bus?.route,
              bus?.registration_year ? `Reg. ${bus.registration_year}` : null,
              bus?.brake_date ? `Break Date: ${formatDisplayDate(bus.brake_date)}` : null,
            ]
              .filter(Boolean)
              .join(' · ') || 'Live daily ledger, compliance alerts, and monthly profit overview.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to={`/buses/${busId}/sheets`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#cbd6d1] bg-white px-3 py-2 text-xs font-medium text-[#0d2621] hover:bg-[#ebf1ee] transition-colors"
          >
            <ClipboardList className="h-3.5 w-3.5" />
            <span>Sheets</span>
          </Link>
          <Link
            to={`/buses/${busId}/settings`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#cbd6d1] bg-white px-3 py-2 text-xs font-medium text-[#0d2621] hover:bg-[#ebf1ee] transition-colors"
          >
            <Settings className="h-3.5 w-3.5" />
            <span>Bus & Team</span>
            {pendingAccessRequests > 0 && (
              <span className="ml-0.5 inline-flex items-center justify-center rounded-full bg-amber-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                {pendingAccessRequests}
              </span>
            )}
          </Link>
          <Link
            to={`/buses/${busId}/sheets/new`}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0d2621] px-4 py-2 text-xs font-semibold text-white hover:bg-[#163830] shadow-xs transition-colors"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Enter Today&apos;s Sheet</span>
          </Link>
        </div>
      </div>

      {pendingAccessRequests > 0 && (
        <WarningBanner tone="warning">
          <div className="flex flex-wrap items-center justify-between gap-2 w-full">
            <span>
              {pendingAccessRequests}{' '}
              {pendingAccessRequests === 1
                ? 'co-owner or manager access request is waiting for your acceptance.'
                : 'co-owner or manager access requests are waiting for your acceptance.'}
            </span>
            <Link
              to={`/buses/${busId}/settings`}
              className="font-semibold underline hover:text-amber-950"
            >
              Review &amp; Accept in Bus &amp; Team
            </Link>
          </div>
        </WarningBanner>
      )}

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-28 bg-white border border-[#e2e9e6] rounded-xl animate-pulse" />
          ))}
        </div>
      ) : (
        <>
          {/* Row 1: 4 Executive KPI Cards with Sparklines */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-[#e2e9e6] rounded-xl p-4 shadow-[0_1px_2px_rgba(13,38,33,0.03)] flex flex-col justify-between gap-2.5">
              <div className="flex items-center gap-2">
                <span className="h-8 w-8 rounded-lg bg-[#ecfdf5] text-[#047857] flex items-center justify-center">
                  <IndianRupee className="h-4 w-4" />
                </span>
                <p className="text-xs font-semibold text-[#60746d]">
                  {selectedMonth === currentMonthIST
                    ? 'Total Balance'
                    : `${formatMonthHeading(selectedMonth)} Total`}
                </p>
              </div>
              <div className="flex items-end justify-between gap-2">
                <p className="text-xl sm:text-2xl font-bold tabular-nums text-[#0d2621]">
                  {formatINR(totalBalance)}
                </p>
                <Sparkline values={sparklineValues} stroke="#0f766e" />
              </div>
              <p className="text-[11px] text-[#60746d]">After daily tyre &amp; sheet exp</p>
            </div>

            <div className="bg-white border border-[#e2e9e6] rounded-xl p-4 shadow-[0_1px_2px_rgba(13,38,33,0.03)] flex flex-col justify-between gap-2.5">
              <div className="flex items-center gap-2">
                <span className="h-8 w-8 rounded-lg bg-[#fef2f2] text-[#b91c1c] flex items-center justify-center">
                  <TrendingDown className="h-4 w-4" />
                </span>
                <p className="text-xs font-semibold text-[#60746d]">Other Expenses Deducted</p>
              </div>
              <div className="flex items-end justify-between gap-2">
                <p className="text-xl sm:text-2xl font-bold tabular-nums text-[#b91c1c]">
                  {deductions.total > 0 ? `-${formatINR(deductions.total)}` : formatINR(0)}
                </p>
                <Sparkline
                  values={[
                    deductions.mechanical,
                    deductions.tyres,
                    deductions.labor,
                    deductions.tax,
                    deductions.insurance,
                    deductions.breakTotal,
                  ]}
                  stroke="#dc2626"
                />
              </div>
              <p className="text-[11px] text-[#60746d] truncate">
                Mech, tyre, break, labor, tax &amp; ins.
              </p>
            </div>

            <div className="bg-white border border-[#e2e9e6] rounded-xl p-4 shadow-[0_1px_2px_rgba(13,38,33,0.03)] flex flex-col justify-between gap-2.5">
              <div className="flex items-center gap-2">
                <span className="h-8 w-8 rounded-lg bg-[#ebf1ee] text-[#0d2621] flex items-center justify-center">
                  <TrendingUp className="h-4 w-4" />
                </span>
                <p className="text-xs font-semibold text-[#60746d]">Net Balance (Profit)</p>
              </div>
              <div className="flex items-end justify-between gap-2">
                <p
                  className={`text-xl sm:text-2xl font-bold tabular-nums ${
                    netBalance < 0 ? 'text-[#b91c1c]' : 'text-[#047857]'
                  }`}
                >
                  {formatINR(netBalance)}
                </p>
                <Sparkline
                  values={sparklineValues}
                  stroke={netBalance < 0 ? '#dc2626' : '#059669'}
                />
              </div>
              <p className="text-[11px] text-[#60746d]">Profit after all deductions</p>
            </div>

            <div className="bg-white border border-[#e2e9e6] rounded-xl p-4 shadow-[0_1px_2px_rgba(13,38,33,0.03)] flex flex-col justify-between gap-2.5">
              <div className="flex items-center gap-2">
                <span className="h-8 w-8 rounded-lg bg-[#fef9e7] text-[#9f6d0d] flex items-center justify-center">
                  <CalendarCheck2 className="h-4 w-4" />
                </span>
                <p className="text-xs font-semibold text-[#60746d]">Days Marked</p>
              </div>
              <div className="flex items-end justify-between gap-2">
                <p className="text-xl sm:text-2xl font-bold tabular-nums text-[#0d2621]">
                  {calendarSummary.markedDays}
                  <span className="text-xs font-medium text-[#60746d] ml-1.5">
                    / {calendarSummary.daysInMonth}
                  </span>
                </p>
                <Sparkline
                  values={[
                    1,
                    Math.max(2, Math.round(calendarSummary.markedDays * 0.4)),
                    Math.max(3, Math.round(calendarSummary.markedDays * 0.7)),
                    Math.max(4, calendarSummary.markedDays),
                  ]}
                  stroke="#c88d17"
                />
              </div>
              <p className="text-[11px] text-[#60746d]">
                {calendarSummary.isMonthEnded
                  ? `${calendarSummary.notRunDays} bus did not run`
                  : `${calendarSummary.unmarkedPastDays} unmarked past`}
              </p>
            </div>
          </div>

          {/* Row 2: Compact Module Pulse Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <Link
              to={`/buses/${busId}/mechanical`}
              className="bg-white border border-[#e2e9e6] hover:border-[#0d2621] rounded-xl p-3.5 transition-colors flex items-center gap-3"
            >
              <span className="h-8 w-8 rounded-lg bg-[#f4f7f6] text-[#29423a] flex items-center justify-center shrink-0">
                <Wrench className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <p className="text-base font-bold tabular-nums text-[#0d2621] truncate">
                  {formatINR(deductions.mechanical)}
                </p>
                <p className="text-[11px] text-[#60746d] truncate">
                  Mechanical ({monthMechanical.length})
                </p>
              </div>
            </Link>

            <Link
              to={`/buses/${busId}/tyres`}
              className="bg-white border border-[#e2e9e6] hover:border-[#0d2621] rounded-xl p-3.5 transition-colors flex items-center gap-3"
            >
              <span className="h-8 w-8 rounded-lg bg-[#f4f7f6] text-[#29423a] flex items-center justify-center shrink-0">
                <Disc className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <p className="text-base font-bold tabular-nums text-[#0d2621] truncate">
                  {formatINR(deductions.tyres)}
                </p>
                <p className="text-[11px] text-[#60746d] truncate">
                  Tyres ({monthTyreCases.length + monthTyrePurchases.length})
                </p>
              </div>
            </Link>

            <Link
              to={`/buses/${busId}/non-mechanical`}
              className="bg-white border border-[#e2e9e6] hover:border-[#0d2621] rounded-xl p-3.5 transition-colors flex items-center gap-3"
            >
              <span className="h-8 w-8 rounded-lg bg-[#f4f7f6] text-[#29423a] flex items-center justify-center shrink-0">
                <Users className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <p className="text-base font-bold tabular-nums text-[#0d2621] truncate">
                  {formatINR(deductions.labor)}
                </p>
                <p className="text-[11px] text-[#60746d] truncate">
                  Non-Mech ({monthLabor.length})
                </p>
              </div>
            </Link>

            <Link
              to={`/buses/${busId}/tax`}
              className="bg-white border border-[#e2e9e6] hover:border-[#0d2621] rounded-xl p-3.5 transition-colors flex items-center gap-3"
            >
              <span className="h-8 w-8 rounded-lg bg-[#f4f7f6] text-[#29423a] flex items-center justify-center shrink-0">
                <ReceiptIndianRupee className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <p className="text-base font-bold tabular-nums text-[#0d2621] truncate">
                  {formatINR(deductions.tax)}
                </p>
                <p className="text-[11px] text-[#60746d] truncate">
                  Tax Paid ({monthPaidTax.length})
                </p>
              </div>
            </Link>

            <Link
              to={`/buses/${busId}/insurance`}
              className="bg-white border border-[#e2e9e6] hover:border-[#0d2621] rounded-xl p-3.5 transition-colors flex items-center gap-3"
            >
              <span className="h-8 w-8 rounded-lg bg-[#f4f7f6] text-[#29423a] flex items-center justify-center shrink-0">
                <ShieldCheck className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <p className="text-base font-bold tabular-nums text-[#0d2621] truncate">
                  {formatINR(deductions.insurance)}
                </p>
                <p className="text-[11px] text-[#60746d] truncate">
                  {insuranceDiff !== null && insuranceDiff < 0
                    ? 'Insurance expired'
                    : insuranceDiff !== null && insuranceDiff <= 30
                      ? `Expires in ${insuranceDiff}d`
                      : 'Insurance active'}
                </p>
              </div>
            </Link>

            <Link
              to={`/buses/${busId}/break`}
              className="bg-white border border-[#e2e9e6] hover:border-[#0d2621] rounded-xl p-3.5 transition-colors flex items-center gap-3"
            >
              <span className="h-8 w-8 rounded-lg bg-[#f4f7f6] text-[#29423a] flex items-center justify-center shrink-0">
                <CalendarClock className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <p className="text-base font-bold tabular-nums text-[#0d2621] truncate">
                  {formatINR(deductions.breakTotal)}
                </p>
                <p className="text-[11px] text-[#60746d] truncate">
                  Break ({monthBreakExpenses.length})
                </p>
              </div>
            </Link>
          </div>

          {/* Row 3: 2-Column Visual Analytics Grid (Area Chart + Donut Progress) */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 bg-white border border-[#e2e9e6] rounded-xl p-5 shadow-[0_1px_2px_rgba(13,38,33,0.03)]">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
                <div>
                  <h2 className="text-sm font-bold text-[#0d2621]">Daily Balance Trend</h2>
                  <div className="flex flex-wrap items-center gap-4 mt-1.5 text-xs">
                    <span className="inline-flex items-center gap-1.5 text-[#60746d]">
                      <span className="h-2 w-2 rounded-full bg-[#0f766e]" />
                      Balance:{' '}
                      <strong className="text-[#0d2621] tabular-nums">
                        {formatINR(totalBalance)}
                      </strong>
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-[#60746d]">
                      <span className="h-2 w-2 rounded-full bg-[#dc2626]" />
                      Deductions:{' '}
                      <strong className="text-[#0d2621] tabular-nums">
                        {formatINR(deductions.total)}
                      </strong>
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-[#60746d]">
                      <span className="h-2 w-2 rounded-full bg-[#dfb032]" />
                      Net Profit:{' '}
                      <strong className="text-[#0d2621] tabular-nums">
                        {formatINR(netBalance)}
                      </strong>
                    </span>
                  </div>
                </div>
                <span className="rounded-lg bg-[#ebf1ee] px-2.5 py-1 text-xs font-semibold text-[#0d2621] self-start">
                  {formatMonthHeading(selectedMonth)}
                </span>
              </div>

              {dailyBalanceSeries.length === 0 ? (
                <div className="h-56 flex items-center justify-center rounded-lg bg-[#f4f7f6] border border-dashed border-[#cbd6d1] text-xs text-[#60746d]">
                  Log daily sheets in {formatMonthHeading(selectedMonth)} to render the balance curve.
                </div>
              ) : (
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={dailyBalanceSeries}>
                      <defs>
                        <linearGradient id="busBalanceGradient" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#0f766e" stopOpacity={0.28} />
                          <stop offset="95%" stopColor="#0f766e" stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e8efec" vertical={false} />
                      <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#60746d' }} axisLine={false} tickLine={false} />
                      <YAxis
                        tick={{ fontSize: 11, fill: '#60746d' }}
                        axisLine={false}
                        tickLine={false}
                        tickFormatter={(v) => `₹${v}`}
                      />
                      <Tooltip
                        formatter={(value: number) => [formatINR(value), 'Daily Balance']}
                        labelFormatter={(_, payload) =>
                          payload?.[0]?.payload?.date ? String(payload[0].payload.date) : ''
                        }
                        contentStyle={{
                          backgroundColor: '#ffffff',
                          border: '1px solid #e2e9e6',
                          borderRadius: '10px',
                          fontSize: '12px',
                        }}
                      />
                      <Area
                        type="monotone"
                        dataKey="balance"
                        stroke="#0f766e"
                        strokeWidth={2.2}
                        fill="url(#busBalanceGradient)"
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div className="bg-white border border-[#e2e9e6] rounded-xl p-5 shadow-[0_1px_2px_rgba(13,38,33,0.03)] flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-[#0d2621]">
                  {totalBalance > 0 ? 'Profit Retention' : 'Month Marking'}
                </h2>
                <span className="text-[11px] font-medium text-[#60746d]">
                  {totalBalance > 0 ? 'Net vs Sheet' : 'Days Logged'}
                </span>
              </div>

              <div className="relative h-40 w-full flex items-center justify-center my-2">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={donutData}
                      dataKey="value"
                      innerRadius={48}
                      outerRadius={66}
                      startAngle={90}
                      endAngle={-270}
                      stroke="none"
                    >
                      {donutData.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                  </PieChart>
                </ResponsiveContainer>
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                  <span className="text-2xl font-bold tabular-nums text-[#0d2621]">
                    {retentionPct}%
                  </span>
                  <span className="text-[10px] font-medium text-[#60746d]">
                    {totalBalance > 0 ? 'Retained' : 'Marked'}
                  </span>
                </div>
              </div>

              <div className="space-y-1.5 border-t border-[#e2e9e6] pt-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-[#60746d]">Mechanical &amp; Labor</span>
                  <span className="font-semibold tabular-nums text-[#0d2621]">
                    {formatINR(round2(deductions.mechanical + deductions.labor))}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#60746d]">Tyres &amp; Resoles</span>
                  <span className="font-semibold tabular-nums text-[#0d2621]">
                    {formatINR(deductions.tyres)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#60746d]">Break Expenses</span>
                  <span className="font-semibold tabular-nums text-[#0d2621]">
                    {formatINR(deductions.breakTotal)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#60746d]">Tax &amp; Insurance</span>
                  <span className="font-semibold tabular-nums text-[#0d2621]">
                    {formatINR(round2(deductions.tax + deductions.insurance))}
                  </span>
                </div>
              </div>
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
              <h2 className="eyebrow">Needs Attention</h2>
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
                      to={`/buses/${busId}/break`}
                      className="text-xs font-semibold underline"
                    >
                      Open Break Options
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
          <div className="bg-white border border-[#e2e9e6] rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(13,38,33,0.03)]">
            <div className="px-5 py-3.5 border-b border-[#e2e9e6] flex items-center justify-between">
              <h2 className="text-sm font-bold text-[#0d2621]">Recent Daily Sheets</h2>
              <Link
                to={`/buses/${busId}/sheets`}
                className="text-xs font-semibold text-[#0f766e] hover:text-[#0d2621]"
              >
                View all sheets →
              </Link>
            </div>
            {recentSheets.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#60746d]">
                No sheets logged yet for this bus.
              </div>
            ) : (
              <div className="divide-y divide-[#ebf1ee]">
                {recentSheets.map((s) => (
                  <Link
                    key={s.id}
                    to={`/buses/${busId}/sheets/${s.id}`}
                    className="px-5 py-3 flex items-center justify-between hover:bg-[#f4f7f6] text-sm transition-colors"
                  >
                    <div>
                      <p className="font-semibold text-[#0d2621]">
                        {formatDisplayDate(s.sheet_date)}
                      </p>
                      <p className="text-xs text-[#60746d]">
                        {[s.driver_name, s.conductor_name].filter(Boolean).join(' · ') || 'No crew names'}
                      </p>
                    </div>
                    <div className="text-right tabular-nums">
                      <p
                        className={`font-bold ${
                          Number(s.balance) < 0 ? 'text-[#b91c1c]' : 'text-[#047857]'
                        }`}
                      >
                        {formatINR(Number(s.balance))}
                      </p>
                      <p className="text-[11px] text-[#60746d]">Balance</p>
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
