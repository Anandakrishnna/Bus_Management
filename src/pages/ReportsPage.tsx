import { useCallback, useEffect, useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Download, FileSpreadsheet } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { supabase } from '../lib/supabase'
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
import {
  formatINR,
  getCurrentMonthIST,
  getMonthDateBounds,
  getTodayIST,
} from '../lib/format'
import {
  buildBusProfitabilityRows,
  buildExpenseBreakdown,
  buildTimeSeries,
  generateProfitabilityCsv,
} from '../lib/reports'
import { EmptyState, StatCard, WarningBanner } from '../components/ui'

type RangePreset = 'this_month' | 'last_month' | 'last_3_months' | 'custom'

function shiftMonth(yearMonth: string, deltaMonths: number): string {
  const [y, m] = yearMonth.split('-').map(Number)
  const d = new Date(Date.UTC(y, m - 1 + deltaMonths, 1))
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
}

export function ReportsPage() {
  const { busId } = useParams<{ busId?: string }>()
  const { buses } = useAuth()
  const ownerBuses = useMemo(() => buses.filter((b) => b.role === 'owner'), [buses])
  const activeBus = ownerBuses.find((b) => b.id === busId) ?? null

  const currentMonth = getCurrentMonthIST()
  const initialBounds = getMonthDateBounds(currentMonth)

  const [scope, setScope] = useState<'single' | 'all'>(busId ? 'single' : 'all')
  const [preset, setPreset] = useState<RangePreset>('this_month')
  const [startDate, setStartDate] = useState(initialBounds.start)
  const [endDate, setEndDate] = useState(initialBounds.end)

  const [loading, setLoading] = useState(true)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [sheets, setSheets] = useState<DailySheetComputed[]>([])
  const [mechanicalWorks, setMechanicalWorks] = useState<MechanicalWork[]>([])
  const [nonMechanicalLabor, setNonMechanicalLabor] = useState<NonMechanicalLabor[]>([])
  const [taxRecords, setTaxRecords] = useState<BusTaxRecord[]>([])
  const [insurancePolicies, setInsurancePolicies] = useState<BusInsurance[]>([])
  const [tyreResoles, setTyreResoles] = useState<BusTyreCase[]>([])
  const [tyrePurchases, setTyrePurchases] = useState<BusTyre[]>([])
  const [breakExpenses, setBreakExpenses] = useState<BusBreakExpense[]>([])

  useEffect(() => {
    if (!busId) setScope('all')
  }, [busId])

  const applyPreset = (nextPreset: RangePreset) => {
    setPreset(nextPreset)
    if (nextPreset === 'this_month') {
      const b = getMonthDateBounds(currentMonth)
      setStartDate(b.start)
      setEndDate(b.end)
    } else if (nextPreset === 'last_month') {
      const b = getMonthDateBounds(shiftMonth(currentMonth, -1))
      setStartDate(b.start)
      setEndDate(b.end)
    } else if (nextPreset === 'last_3_months') {
      const startB = getMonthDateBounds(shiftMonth(currentMonth, -2))
      const endB = getMonthDateBounds(currentMonth)
      setStartDate(startB.start)
      setEndDate(endB.end)
    }
  }

  const targetBusIds = useMemo(() => {
    if (scope === 'single' && activeBus) return [activeBus.id]
    return ownerBuses.map((b) => b.id)
  }, [activeBus, ownerBuses, scope])

  const loadReports = useCallback(async () => {
    if (
      targetBusIds.length === 0 ||
      !/^\d{4}-\d{2}-\d{2}$/.test(startDate) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(endDate) ||
      startDate > endDate
    ) {
      setLoading(false)
      if (startDate && endDate && startDate > endDate) {
        setErrorMsg('Start date must be on or before end date.')
      }
      return
    }
    setLoading(true)
    setErrorMsg(null)

    try {
      const [sheetsRes, mechRes, laborRes, taxRes, insRes, tyreCasesRes, tyrePurchasesRes, breakExpRes] =
        await Promise.all([
          supabase
            .from('daily_sheets_computed')
            .select('*')
            .in('bus_id', targetBusIds)
            .gte('sheet_date', startDate)
            .lte('sheet_date', endDate)
            .order('sheet_date', { ascending: true }),
          supabase
            .from('mechanical_works')
            .select('*')
            .in('bus_id', targetBusIds)
            .gte('work_date', startDate)
            .lte('work_date', endDate),
          supabase
            .from('non_mechanical_labor')
            .select('*')
            .in('bus_id', targetBusIds)
            .gte('work_date', startDate)
            .lte('work_date', endDate),
          supabase
            .from('bus_tax_records')
            .select('*')
            .in('bus_id', targetBusIds)
            .eq('status', 'paid')
            .gte('paid_date', startDate)
            .lte('paid_date', endDate),
          supabase
            .from('bus_insurance')
            .select('*')
            .in('bus_id', targetBusIds)
            .gte('start_date', startDate)
            .lte('start_date', endDate),
          supabase
            .from('bus_tyre_cases')
            .select('*')
            .in('bus_id', targetBusIds)
            .gte('event_date', startDate)
            .lte('event_date', endDate),
          supabase
            .from('bus_tyres')
            .select('*')
            .in('bus_id', targetBusIds)
            .gte('purchase_date', startDate)
            .lte('purchase_date', endDate),
          supabase
            .from('bus_break_expenses')
            .select('*')
            .in('bus_id', targetBusIds)
            .gte('expense_date', startDate)
            .lte('expense_date', endDate),
        ])

      const firstErr =
        sheetsRes.error ||
        mechRes.error ||
        laborRes.error ||
        taxRes.error ||
        insRes.error ||
        tyreCasesRes.error ||
        tyrePurchasesRes.error ||
        breakExpRes.error
      if (firstErr) {
        setErrorMsg(firstErr.message)
        return
      }

      setSheets((sheetsRes.data ?? []) as DailySheetComputed[])
      setMechanicalWorks((mechRes.data ?? []) as MechanicalWork[])
      setNonMechanicalLabor((laborRes.data ?? []) as NonMechanicalLabor[])
      setTaxRecords((taxRes.data ?? []) as BusTaxRecord[])
      setInsurancePolicies((insRes.data ?? []) as BusInsurance[])
      setTyreResoles((tyreCasesRes.data ?? []) as BusTyreCase[])
      setTyrePurchases((tyrePurchasesRes.data ?? []) as BusTyre[])
      setBreakExpenses((breakExpRes.data ?? []) as BusBreakExpense[])
    } finally {
      setLoading(false)
    }
  }, [endDate, startDate, targetBusIds])

  useEffect(() => {
    void loadReports()
  }, [loadReports])

  const busRows = useMemo(() => {
    const scopedBuses =
      scope === 'single' && activeBus ? [activeBus] : ownerBuses
    return buildBusProfitabilityRows({
      buses: scopedBuses,
      sheets,
      mechanicalWorks,
      nonMechanicalLabor,
      taxRecords,
      insurancePolicies,
      tyreResoles,
      tyrePurchases,
      breakExpenses,
    })
  }, [
    activeBus,
    breakExpenses,
    insurancePolicies,
    mechanicalWorks,
    nonMechanicalLabor,
    ownerBuses,
    scope,
    sheets,
    taxRecords,
    tyrePurchases,
    tyreResoles,
  ])

  const totals = useMemo(() => {
    return busRows.reduce(
      (acc, r) => {
        acc.collection += r.collection
        acc.sheetExpense += r.sheetExpense
        acc.sheetBalance += r.sheetBalance
        acc.mechanicalCost += r.mechanicalCost
        acc.tyreModuleCost += r.tyreModuleCost
        acc.nonMechanicalCost += r.nonMechanicalCost
        acc.taxPaidCost += r.taxPaidCost
        acc.insurancePremiumCost += r.insurancePremiumCost
        acc.breakExpenseCost += r.breakExpenseCost ?? 0
        acc.overheadsTotal += r.overheadsTotal
        acc.netProfit += r.netProfit
        return acc
      },
      {
        collection: 0,
        sheetExpense: 0,
        sheetBalance: 0,
        mechanicalCost: 0,
        tyreModuleCost: 0,
        nonMechanicalCost: 0,
        taxPaidCost: 0,
        insurancePremiumCost: 0,
        breakExpenseCost: 0,
        overheadsTotal: 0,
        netProfit: 0,
      }
    )
  }, [busRows])

  const timeSeries = useMemo(() => {
    const daySpan =
      (new Date(endDate).getTime() - new Date(startDate).getTime()) / (1000 * 60 * 60 * 24)
    return buildTimeSeries(sheets, daySpan > 45 ? 'month' : 'day')
  }, [endDate, sheets, startDate])

  const expenseBreakdown = useMemo(
    () =>
      buildExpenseBreakdown(
        sheets,
        totals.mechanicalCost,
        totals.nonMechanicalCost,
        totals.taxPaidCost,
        totals.insurancePremiumCost,
        totals.tyreModuleCost,
        totals.breakExpenseCost
      ),
    [sheets, totals]
  )

  const handleExportCsv = () => {
    const csv = generateProfitabilityCsv(busRows)
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `bus-report-${startDate}-to-${endDate}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const hasAnyActivity =
    sheets.length > 0 ||
    mechanicalWorks.length > 0 ||
    nonMechanicalLabor.length > 0 ||
    taxRecords.length > 0 ||
    insurancePolicies.length > 0 ||
    tyreResoles.length > 0 ||
    tyrePurchases.length > 0 ||
    breakExpenses.length > 0

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-semibold text-slate-900 tracking-tight">
              Reports & P&L
            </h1>
            {scope === 'single' && activeBus && (
              <span className="text-xs font-medium px-2 py-0.5 rounded bg-slate-200 text-slate-800">
                {activeBus.registration_number}
              </span>
            )}
            {scope === 'all' && (
              <span className="text-xs font-medium px-2 py-0.5 rounded bg-slate-900 text-white">
                All Owned Buses ({ownerBuses.length})
              </span>
            )}
          </div>
          <p className="text-sm text-slate-500 mt-0.5">
            Daily sheet performance combined with mechanical, tyre resole, labor, tax, and insurance costs.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {ownerBuses.length > 1 && activeBus && (
            <div className="inline-flex rounded-md border border-slate-300 bg-white p-0.5 text-xs font-medium">
              <button
                type="button"
                onClick={() => setScope('single')}
                className={`px-2.5 py-1 rounded cursor-pointer ${
                  scope === 'single' ? 'bg-slate-900 text-white' : 'text-slate-700'
                }`}
              >
                {activeBus.registration_number}
              </button>
              <button
                type="button"
                onClick={() => setScope('all')}
                className={`px-2.5 py-1 rounded cursor-pointer ${
                  scope === 'all' ? 'bg-slate-900 text-white' : 'text-slate-700'
                }`}
              >
                All Buses
              </button>
            </div>
          )}

          <select
            value={preset}
            onChange={(e) => applyPreset(e.target.value as RangePreset)}
            aria-label="Date range preset"
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-slate-900 focus:outline-none"
          >
            <option value="this_month">This Month</option>
            <option value="last_month">Last Month</option>
            <option value="last_3_months">Last 3 Months</option>
            <option value="custom">Custom Range</option>
          </select>

          <input
            type="date"
            value={startDate}
            max={getTodayIST()}
            onChange={(e) => {
              setPreset('custom')
              setStartDate(e.target.value)
            }}
            aria-label="Start date"
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:border-slate-900 focus:outline-none"
          />
          <input
            type="date"
            value={endDate}
            onChange={(e) => {
              setPreset('custom')
              setEndDate(e.target.value)
            }}
            aria-label="End date"
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:border-slate-900 focus:outline-none"
          />

          <button
            type="button"
            disabled={busRows.length === 0}
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {errorMsg && <WarningBanner tone="error">{errorMsg}</WarningBanner>}

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
        <StatCard label="Collection" value={formatINR(totals.collection)} />
        <StatCard label="Sheet Expenses" value={formatINR(totals.sheetExpense)} />
        <StatCard
          label="Sheet Balance"
          value={formatINR(totals.sheetBalance)}
          tone={totals.sheetBalance < 0 ? 'negative' : 'neutral'}
        />
        <StatCard
          label="Bus Overheads"
          value={formatINR(totals.overheadsTotal)}
          subtext="Mech, labor, paid tax, ins"
        />
        <StatCard
          label="Net Business P&L"
          value={formatINR(totals.netProfit)}
          tone={totals.netProfit < 0 ? 'negative' : 'positive'}
        />
      </div>

      {loading ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="h-72 rounded-lg bg-white border border-slate-200 animate-pulse" />
          <div className="h-72 rounded-lg bg-white border border-slate-200 animate-pulse" />
        </div>
      ) : !hasAnyActivity ? (
        <EmptyState
          icon={<FileSpreadsheet className="h-8 w-8" />}
          title="No report data in this date range"
          description="Try widening the date range or log daily collection sheets, mechanical works, or tax payments."
        />
      ) : (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Collection vs Expense & Balance */}
            <div className="bg-white border border-slate-200 rounded-lg p-4 sm:p-5">
              <h2 className="text-sm font-semibold text-slate-900 mb-4">
                Collection vs. Expense
              </h2>
              {timeSeries.length === 0 ? (
                <p className="text-xs text-slate-500 py-12 text-center">
                  No daily sheets logged in this period.
                </p>
              ) : (
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={timeSeries}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e9e6" vertical={false} />
                      <XAxis dataKey="period" tick={{ fontSize: 11, fill: '#60746d' }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fontSize: 11, fill: '#60746d' }} axisLine={false} tickLine={false} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#ffffff',
                          border: '1px solid #e2e9e6',
                          borderRadius: '10px',
                          color: '#0d2621',
                        }}
                        formatter={(value: number) => formatINR(Number(value))}
                      />
                      <Legend wrapperStyle={{ fontSize: '12px' }} />
                      <Bar dataKey="collection" name="Collection" fill="#0d2621" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="expense" name="Expense" fill="#dc2626" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="balance" name="Balance" fill="#0f766e" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            {/* Expense Breakdown */}
            <div className="bg-white border border-slate-200 rounded-lg p-4 sm:p-5">
              <h2 className="text-sm font-semibold text-slate-900 mb-4">
                Cost Breakdown
              </h2>
              {expenseBreakdown.length === 0 ? (
                <p className="text-xs text-slate-500 py-12 text-center">
                  No expenses recorded in this period.
                </p>
              ) : (
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={expenseBreakdown} layout="vertical" margin={{ left: 8 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e9e6" horizontal={false} />
                      <XAxis type="number" tick={{ fontSize: 11, fill: '#60746d' }} axisLine={false} tickLine={false} />
                      <YAxis
                        type="category"
                        dataKey="category"
                        width={115}
                        tick={{ fontSize: 10, fill: '#29423a' }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#ffffff',
                          border: '1px solid #e2e9e6',
                          borderRadius: '10px',
                          color: '#0d2621',
                        }}
                        formatter={(value: number) => formatINR(Number(value))}
                      />
                      <Bar dataKey="amount" name="Amount" radius={[0, 4, 4, 0]}>
                        {expenseBreakdown.map((entry, idx) => (
                          <Cell
                            key={entry.category}
                            fill={idx % 3 === 0 ? '#0d2621' : idx % 3 === 1 ? '#0f766e' : '#dfb032'}
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>

          {/* Cross-Bus Profitability Comparison */}
          {busRows.length > 1 && (
            <div className="bg-white border border-slate-200 rounded-lg p-4 sm:p-5 space-y-4">
              <h2 className="text-sm font-semibold text-slate-900">
                Cross-Bus Profitability Comparison
              </h2>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={busRows}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e9e6" vertical={false} />
                    <XAxis
                      dataKey="registrationNumber"
                      tick={{ fontSize: 11, fill: '#29423a' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis tick={{ fontSize: 11, fill: '#60746d' }} axisLine={false} tickLine={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#ffffff',
                        border: '1px solid #e2e9e6',
                        borderRadius: '10px',
                        color: '#0d2621',
                      }}
                      formatter={(value: number) => formatINR(Number(value))}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Bar dataKey="collection" name="Collection" fill="#0d2621" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="sheetExpense" name="Sheet Expense" fill="#dc2626" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="netProfit" name="Net P&L" fill="#0f766e" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {/* Detailed P&L Table */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200">
              <h2 className="text-sm font-semibold text-slate-900">
                Bus P&L Summary ({startDate} to {endDate})
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <th className="py-3 px-4">Bus</th>
                    <th className="py-3 px-4 text-right">Sheets</th>
                    <th className="py-3 px-4 text-right">Collection</th>
                    <th className="py-3 px-4 text-right">Sheet Exp</th>
                    <th className="py-3 px-4 text-right">Sheet Bal</th>
                    <th className="py-3 px-4 text-right">Mech & Labor</th>
                    <th className="py-3 px-4 text-right">Tax & Ins</th>
                    <th className="py-3 px-4 text-right">Net P&L</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {busRows.map((r) => (
                    <tr key={r.busId} className="hover:bg-slate-50">
                      <td className="py-3 px-4">
                        <p className="font-medium text-slate-900">{r.registrationNumber}</p>
                        {r.busName && <p className="text-xs text-slate-500">{r.busName}</p>}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums text-slate-600">
                        {r.sheetsCount}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums text-slate-900">
                        {formatINR(r.collection)}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums text-slate-700">
                        {formatINR(r.sheetExpense)}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums text-slate-900">
                        {formatINR(r.sheetBalance)}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums text-slate-700">
                        {formatINR(r.mechanicalCost + r.nonMechanicalCost)}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums text-slate-700">
                        {formatINR(r.taxPaidCost + r.insurancePremiumCost)}
                      </td>
                      <td
                        className={`py-3 px-4 text-right tabular-nums font-semibold ${
                          r.netProfit < 0 ? 'text-red-700' : 'text-emerald-700'
                        }`}
                      >
                        {formatINR(r.netProfit)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
