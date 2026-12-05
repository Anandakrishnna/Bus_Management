import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { AlertTriangle, ClipboardList, Plus, Trash2 } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { supabase } from '../lib/supabase'
import { useRealtimeRefresh } from '../lib/useRealtimeRefresh'
import type { DailySheetComputed } from '../types/database'
import {
  formatDisplayDate,
  formatINR,
  getCurrentMonthIST,
  getMonthDateBounds,
} from '../lib/format'
import { ConfirmModal, EmptyState, StatCard, WarningBanner } from '../components/ui'
import { MonthlySheetCalendar } from '../components/MonthlySheetCalendar'

export function SheetsListPage() {
  const { busId } = useParams<{ busId: string }>()
  const { buses, getBusRole } = useAuth()
  const bus = buses.find((b) => b.id === busId)
  const role = getBusRole(busId)
  const isOwner = role === 'owner'

  const currentMonthIST = getCurrentMonthIST()
  const [selectedMonth, setSelectedMonth] = useState(currentMonthIST)
  const [sheets, setSheets] = useState<DailySheetComputed[]>([])
  const [loading, setLoading] = useState(true)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [sheetToDelete, setSheetToDelete] = useState<DailySheetComputed | null>(null)
  const [deleting, setDeleting] = useState(false)

  // Managers are always pinned to current IST calendar month
  const activeMonth = isOwner ? selectedMonth : currentMonthIST

  const loadSheets = useCallback(async () => {
    if (!busId) return
    setLoading(true)
    setErrorMsg(null)
    try {
      const { start, end } = getMonthDateBounds(activeMonth)
      const { data, error } = await supabase
        .from('daily_sheets_computed')
        .select('*')
        .eq('bus_id', busId)
        .gte('sheet_date', start)
        .lte('sheet_date', end)
        .order('sheet_date', { ascending: false })

      if (error) {
        setErrorMsg(error.message)
        return
      }
      setSheets((data ?? []) as DailySheetComputed[])
    } finally {
      setLoading(false)
    }
  }, [activeMonth, busId])

  useEffect(() => {
    void loadSheets()
  }, [loadSheets])

  useRealtimeRefresh(`sheets-${busId ?? 'none'}`, Boolean(busId), loadSheets)

  const totals = useMemo(() => {
    return sheets.reduce(
      (acc, s) => {
        acc.collection += Number(s.collection) || 0
        acc.expense += Number(s.expense) || 0
        acc.balance += Number(s.balance) || 0
        return acc
      },
      { collection: 0, expense: 0, balance: 0 }
    )
  }, [sheets])

  const handleDeleteSheet = async () => {
    if (!sheetToDelete) return
    setDeleting(true)
    try {
      const { error } = await supabase
        .from('daily_sheets')
        .delete()
        .eq('id', sheetToDelete.id)
      if (error) {
        setErrorMsg(error.message)
      } else {
        setSheetToDelete(null)
        await loadSheets()
      }
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-semibold text-slate-900 tracking-tight">
              Collection Sheets
            </h1>
            {bus && (
              <span className="text-xs font-medium px-2 py-0.5 rounded bg-slate-200 text-slate-800">
                {bus.registration_number}
              </span>
            )}
          </div>
          <p className="text-sm text-slate-500 mt-0.5">
            {isOwner
              ? 'View, enter, or edit daily collection sheets for any month.'
              : 'Manager access: view and enter sheets for the current calendar month only.'}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {isOwner ? (
            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value || currentMonthIST)}
              aria-label="Filter by month"
              className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
            />
          ) : (
            <span className="text-xs font-medium px-2.5 py-2 rounded-md border border-slate-200 bg-white text-slate-700">
              {currentMonthIST} (Current Month)
            </span>
          )}
          <Link
            to={`/buses/${busId}/sheets/new`}
            className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-slate-800"
          >
            <Plus className="h-4 w-4" />
            <span>New Sheet</span>
          </Link>
        </div>
      </div>

      {errorMsg && <WarningBanner tone="error">{errorMsg}</WarningBanner>}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <StatCard label="Collection" value={formatINR(totals.collection)} />
        <StatCard label="Expense" value={formatINR(totals.expense)} />
        <StatCard
          label="Balance"
          value={formatINR(totals.balance)}
          tone={totals.balance < 0 ? 'negative' : 'positive'}
        />
        <StatCard label="Sheets Logged" value={sheets.length} />
      </div>

      {!loading && busId && (
        <MonthlySheetCalendar
          busId={busId}
          yearMonth={activeMonth}
          sheets={sheets}
          canSwitchMonth={isOwner}
          onChangeMonth={setSelectedMonth}
          showBalance={isOwner}
        />
      )}

      {loading ? (
        <div className="space-y-2">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-16 rounded-lg bg-white border border-slate-200 animate-pulse" />
          ))}
        </div>
      ) : sheets.length === 0 ? (
        <EmptyState
          icon={<ClipboardList className="h-8 w-8" />}
          title={`No sheets logged for ${activeMonth}`}
          description="Record your first daily collection sheet with driver/conductor wages, fuel, stand fee, and any custom items."
          action={
            <Link
              to={`/buses/${busId}/sheets/new`}
              className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Enter Daily Sheet</span>
            </Link>
          }
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Crew</th>
                  <th className="py-3 px-4 text-right">Collection</th>
                  <th className="py-3 px-4 text-right">Batha</th>
                  <th className="py-3 px-4 text-right">Expense</th>
                  <th className="py-3 px-4 text-right">Balance</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sheets.map((s) => {
                  const hasStandWarn = Number(s.stand_fee) !== 55
                  const hasNegWarn = Number(s.balance) < 0
                  return (
                    <tr key={s.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-medium text-slate-900 whitespace-nowrap">
                        <Link
                          to={`/buses/${busId}/sheets/${s.id}`}
                          className="hover:underline inline-flex items-center gap-1.5"
                        >
                          <span>{formatDisplayDate(s.sheet_date)}</span>
                          {(hasStandWarn || hasNegWarn) && (
                            <AlertTriangle
                              className="h-3.5 w-3.5 text-amber-600"
                              aria-label="Has non-blocking warning"
                            />
                          )}
                        </Link>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600">
                        {[s.driver_name, s.conductor_name, s.cleaner_name]
                          .filter(Boolean)
                          .join(' · ') || '—'}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums font-medium text-slate-900">
                        {formatINR(Number(s.collection))}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums text-slate-600">
                        {formatINR(Number(s.batha))}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums text-slate-700">
                        {formatINR(Number(s.expense))}
                      </td>
                      <td
                        className={`py-3 px-4 text-right tabular-nums font-semibold ${
                          Number(s.balance) < 0 ? 'text-red-700' : 'text-emerald-700'
                        }`}
                      >
                        {formatINR(Number(s.balance))}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-3">
                          <Link
                            to={`/buses/${busId}/sheets/${s.id}`}
                            className="text-xs font-medium text-slate-700 hover:text-slate-900 underline"
                          >
                            Edit
                          </Link>
                          {isOwner && (
                            <button
                              type="button"
                              onClick={() => setSheetToDelete(s)}
                              aria-label={`Delete sheet ${s.sheet_date}`}
                              className="text-slate-400 hover:text-red-600 cursor-pointer"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(sheetToDelete)}
        title={`Delete sheet for ${sheetToDelete ? formatDisplayDate(sheetToDelete.sheet_date) : ''}?`}
        description="This permanently removes the daily sheet and its custom items."
        confirmLabel="Delete sheet"
        destructive
        busy={deleting}
        onConfirm={handleDeleteSheet}
        onCancel={() => setSheetToDelete(null)}
      />
    </div>
  )
}
