import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { AlertTriangle, Award, ClipboardList, Download, Plus, Trash2, TrendingUp } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { supabase } from '../lib/supabase'
import { useRealtimeRefresh } from '../lib/useRealtimeRefresh'
import { downloadMonthlySheetsPdf } from '../lib/sheetPdfExport'
import type { DailySheetComputed, DailySheetCustomField } from '../types/database'
import {
  formatDisplayDate,
  formatINR,
  getCurrentMonthIST,
  getMonthDateBounds,
} from '../lib/format'
import { findMonthlyPeakSheets, getSheetAllExpenseDetails } from '../lib/sheetHighlights'
import { ConfirmModal, EmptyState, MonthYearSelect, WarningBanner } from '../components/ui'

interface PeakSheetCardProps {
  busId?: string
  kind: 'collection' | 'balance'
  sheet: DailySheetComputed
  customFields: DailySheetCustomField[]
}

function PeakSheetCard({ busId, kind, sheet, customFields }: PeakSheetCardProps) {
  const isCollection = kind === 'collection'
  const headlineAmount = isCollection ? Number(sheet.collection) || 0 : Number(sheet.balance) || 0
  const details = getSheetAllExpenseDetails(sheet, customFields)

  return (
    <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
            {isCollection ? (
              <TrendingUp className="h-3.5 w-3.5 text-slate-700" />
            ) : (
              <Award className="h-3.5 w-3.5 text-emerald-700" />
            )}
            <span>{isCollection ? 'Highest Collection in Month' : 'Highest Balance in Month'}</span>
          </div>
          <div className="flex items-baseline gap-2.5 mt-1 flex-wrap">
            <span
              className={`text-2xl font-semibold tabular-nums ${
                !isCollection && headlineAmount >= 0
                  ? 'text-emerald-700'
                  : !isCollection && headlineAmount < 0
                    ? 'text-red-700'
                    : 'text-slate-900'
              }`}
            >
              {formatINR(headlineAmount)}
            </span>
            <span className="text-xs font-medium px-2 py-0.5 rounded bg-slate-100 text-slate-800">
              {formatDisplayDate(sheet.sheet_date)}
            </span>
          </div>
        </div>

        <Link
          to={`/buses/${busId}/sheets/${sheet.id}`}
          className="text-xs font-medium text-slate-700 hover:text-slate-900 underline shrink-0"
        >
          Open Sheet
        </Link>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 rounded-md bg-slate-50 border border-slate-100 px-3 py-2 text-xs">
        <div>
          <p className="text-[10px] font-medium uppercase tracking-wider text-slate-500">Collection</p>
          <p className="font-semibold text-slate-900 tabular-nums mt-0.5">
            {formatINR(Number(sheet.collection) || 0)}
          </p>
        </div>
        <div>
          <p className="text-[10px] font-medium uppercase tracking-wider text-slate-500">Batha</p>
          <p className="font-semibold text-slate-900 tabular-nums mt-0.5">
            {formatINR(Number(sheet.batha) || 0)}
          </p>
        </div>
        <div>
          <p className="text-[10px] font-medium uppercase tracking-wider text-slate-500">Expense</p>
          <p className="font-semibold text-slate-900 tabular-nums mt-0.5">
            {formatINR(Number(sheet.expense) || 0)}
          </p>
        </div>
        <div>
          <p className="text-[10px] font-medium uppercase tracking-wider text-slate-500">Balance</p>
          <p
            className={`font-semibold tabular-nums mt-0.5 ${
              (Number(sheet.balance) || 0) < 0 ? 'text-red-700' : 'text-emerald-700'
            }`}
          >
            {formatINR(Number(sheet.balance) || 0)}
          </p>
        </div>
      </div>

      <p className="text-xs text-slate-600">
        Crew: Driver {sheet.driver_name || '—'} · Conductor {sheet.conductor_name || '—'} · Cleaner{' '}
        {sheet.cleaner_name || '—'}
      </p>

      <div className="border-t border-slate-100 pt-2.5 grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-1 text-xs">
        {details.map((item, idx) => (
          <div key={`${item.label}-${idx}`} className="flex items-center justify-between gap-2">
            <span
              className={`truncate ${item.amount > 0 ? 'text-slate-700' : 'text-slate-400'}`}
              title={item.note ? `${item.label} (${item.note})` : item.label}
            >
              {item.label}
              {item.note ? ` (${item.note})` : ''}
            </span>
            <span
              className={`tabular-nums shrink-0 ${
                item.amount > 0 ? 'font-medium text-slate-900' : 'text-slate-400'
              }`}
            >
              {formatINR(item.amount)}
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}

export function SheetsListPage() {
  const { busId } = useParams<{ busId: string }>()
  const { buses, getBusRole } = useAuth()
  const bus = buses.find((b) => b.id === busId)
  const role = getBusRole(busId)
  const isOwner = role === 'owner'

  const currentMonthIST = getCurrentMonthIST()
  const [selectedMonth, setSelectedMonth] = useState(currentMonthIST)
  const [sheets, setSheets] = useState<DailySheetComputed[]>([])
  const [customFieldsBySheet, setCustomFieldsBySheet] = useState<
    Record<string, DailySheetCustomField[]>
  >({})
  const [loading, setLoading] = useState(true)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [sheetToDelete, setSheetToDelete] = useState<DailySheetComputed | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [exportingPdf, setExportingPdf] = useState(false)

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

      const loadedSheets = (data ?? []) as DailySheetComputed[]
      const peaks = findMonthlyPeakSheets(loadedSheets)
      const peakIds = Array.from(
        new Set(
          [peaks.highestCollection?.id, peaks.highestBalance?.id].filter((id): id is string =>
            Boolean(id)
          )
        )
      )

      const cfMap: Record<string, DailySheetCustomField[]> = {}
      if (peakIds.length > 0) {
        const { data: cfData } = await supabase
          .from('daily_sheet_custom_fields')
          .select('*')
          .in('sheet_id', peakIds)
        for (const cf of (cfData ?? []) as DailySheetCustomField[]) {
          if (!cf.sheet_id) continue
          if (!cfMap[cf.sheet_id]) cfMap[cf.sheet_id] = []
          cfMap[cf.sheet_id].push(cf)
        }
      }

      setSheets(loadedSheets)
      setCustomFieldsBySheet(cfMap)
    } finally {
      setLoading(false)
    }
  }, [activeMonth, busId])

  useEffect(() => {
    void loadSheets()
  }, [loadSheets])

  useRealtimeRefresh(`sheets-${busId ?? 'none'}`, Boolean(busId), loadSheets)

  const { highestCollection, highestBalance } = useMemo(
    () => findMonthlyPeakSheets(sheets),
    [sheets]
  )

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

  const handleExportMonthPdf = async () => {
    if (!bus || sheets.length === 0) return
    setExportingPdf(true)
    try {
      await downloadMonthlySheetsPdf({
        bus,
        yearMonth: activeMonth,
        sheets,
        customFieldsBySheet,
      })
    } finally {
      setExportingPdf(false)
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

        <div className="flex flex-wrap items-center gap-2.5">
          {isOwner ? (
            <MonthYearSelect
              value={selectedMonth}
              onChange={(next) => setSelectedMonth(next || currentMonthIST)}
              ariaLabel="Filter sheets"
            />
          ) : (
            <span className="text-xs font-medium px-2.5 py-2 rounded-md border border-slate-200 bg-white text-slate-700">
              {currentMonthIST} (Current Month)
            </span>
          )}
          <button
            type="button"
            disabled={exportingPdf || sheets.length === 0}
            onClick={handleExportMonthPdf}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#cbd6d1] bg-white px-3 py-2 text-xs font-semibold text-[#0d2621] hover:bg-[#ebf1ee] disabled:opacity-50 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            <span>{exportingPdf ? 'Exporting…' : 'Export PDF'}</span>
          </button>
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

      {loading ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="h-48 rounded-lg bg-white border border-slate-200 animate-pulse" />
            <div className="h-48 rounded-lg bg-white border border-slate-200 animate-pulse" />
          </div>
          <div className="space-y-2">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-16 rounded-lg bg-white border border-slate-200 animate-pulse" />
            ))}
          </div>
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
        <>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {highestCollection && (
              <PeakSheetCard
                busId={busId}
                kind="collection"
                sheet={highestCollection}
                customFields={customFieldsBySheet[highestCollection.id] ?? []}
              />
            )}
            {highestBalance && (
              <PeakSheetCard
                busId={busId}
                kind="balance"
                sheet={highestBalance}
                customFields={customFieldsBySheet[highestBalance.id] ?? []}
              />
            )}
          </div>

          {/* Mobile card list so Edit and Delete are always directly visible without scrolling */}
          <div className="sm:hidden space-y-2.5">
            {sheets.map((s) => {
              const hasStandWarn = Number(s.stand_fee) !== 55
              const hasNegWarn = Number(s.balance) < 0
              const crewLabel =
                [s.driver_name, s.conductor_name, s.cleaner_name].filter(Boolean).join(' · ') ||
                '—'
              return (
                <div
                  key={`mobile-${s.id}`}
                  className="bg-white border border-slate-200 rounded-lg p-3.5 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <Link
                        to={`/buses/${busId}/sheets/${s.id}`}
                        className="font-semibold text-sm text-slate-900 inline-flex items-center gap-1.5"
                      >
                        <span>{formatDisplayDate(s.sheet_date)}</span>
                        {(hasStandWarn || hasNegWarn) && (
                          <AlertTriangle
                            className="h-3.5 w-3.5 text-amber-600"
                            aria-label="Has non-blocking warning"
                          />
                        )}
                      </Link>
                      <p className="text-xs text-slate-500 truncate mt-0.5">{crewLabel}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <p
                        className={`text-sm font-bold tabular-nums ${
                          Number(s.balance) < 0 ? 'text-red-700' : 'text-emerald-700'
                        }`}
                      >
                        {formatINR(Number(s.balance))}
                      </p>
                      <p className="text-[11px] text-slate-500 tabular-nums">
                        Coll. {formatINR(Number(s.collection))}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                    <Link
                      to={`/buses/${busId}/sheets/${s.id}`}
                      className="inline-flex items-center rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50"
                    >
                      Edit
                    </Link>
                    {isOwner && (
                      <button
                        type="button"
                        onClick={() => setSheetToDelete(s)}
                        className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-white px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Delete</span>
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>

          <div className="hidden sm:block bg-white border border-slate-200 rounded-lg overflow-hidden">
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
        </>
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
