import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Download, Pencil, Plus, Trash2 } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { supabase } from '../lib/supabase'
import { downloadSingleSheetPdf } from '../lib/sheetPdfExport'
import {
  computeSheetTotals,
  getSheetWarnings,
  parseAmount,
} from '../lib/sheetCalculations'
import {
  DuplicateSheetDateError,
  saveDailySheet,
} from '../lib/sheetsService'
import { logAppError } from '../lib/errorLogger'
import {
  formatDisplayDate,
  formatINR,
  getCurrentMonthIST,
  getMonthDateBounds,
  getTodayIST,
  isDateInCurrentISTMonth,
} from '../lib/format'
import type { DailySheet, DailySheetCustomField } from '../types/database'
import { ConfirmModal, WarningBanner } from '../components/ui'

interface CustomRow {
  localId: string
  label: string
  amount: string
}

const NUMERIC_FIELD_ORDER = [
  'driverWage',
  'conductorWage',
  'cleanerWage',
  'diesel',
  'oilGrease',
  'tyre',
  'spareParts',
  'workshop',
  'standFee',
  'washing',
  'othersAmount',
  'collection',
] as const

type NumericFieldKey = (typeof NUMERIC_FIELD_ORDER)[number]

export function SheetFormPage() {
  const { busId, sheetId } = useParams<{ busId: string; sheetId?: string }>()
  const [searchParams] = useSearchParams()
  const isEdit = Boolean(sheetId)
  const navigate = useNavigate()
  const { buses, getBusRole } = useAuth()
  const bus = buses.find((b) => b.id === busId)
  const role = getBusRole(busId)
  const isOwner = role === 'owner'
  const isManager = role === 'manager'

  const currentMonthBounds = useMemo(
    () => getMonthDateBounds(getCurrentMonthIST()),
    []
  )

  const initialDate = useMemo(() => {
    const requested = searchParams.get('date')
    const today = getTodayIST()
    if (!requested || !/^\d{4}-\d{2}-\d{2}$/.test(requested) || requested > today) {
      return today
    }
    if (isManager && !isDateInCurrentISTMonth(requested)) {
      return today
    }
    return requested
  }, [isManager, searchParams])

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [isEditing, setIsEditing] = useState(!sheetId)
  const [deleteModalOpen, setDeleteModalOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [exportingPdf, setExportingPdf] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [duplicateSheetId, setDuplicateSheetId] = useState<string | null>(null)
  const [savedToast, setSavedToast] = useState<string | null>(null)

  const [sheetDate, setSheetDate] = useState(initialDate)
  const [driverName, setDriverName] = useState('')
  const [conductorName, setConductorName] = useState('')
  const [cleanerName, setCleanerName] = useState('')

  const [amounts, setAmounts] = useState<Record<NumericFieldKey, string>>({
    driverWage: '',
    conductorWage: '',
    cleanerWage: '',
    diesel: '',
    oilGrease: '',
    tyre: '',
    spareParts: '',
    workshop: '',
    standFee: '55',
    washing: '',
    othersAmount: '',
    collection: '',
  })
  const [othersNote, setOthersNote] = useState('')
  const [customRows, setCustomRows] = useState<CustomRow[]>([])

  const inputRefs = useRef<Partial<Record<NumericFieldKey, HTMLInputElement | null>>>({})

  const loadSheetData = useCallback(
    async (isCancelled?: () => boolean) => {
      if (!busId) return
      setLoading(true)
      setErrorMsg(null)
      setDuplicateSheetId(null)

      try {
        if (sheetId) {
          const [sheetRes, customRes] = await Promise.all([
            supabase
              .from('daily_sheets')
              .select('*')
              .eq('id', sheetId)
              .eq('bus_id', busId)
              .single(),
            supabase
              .from('daily_sheet_custom_fields')
              .select('*')
              .eq('sheet_id', sheetId)
              .order('created_at', { ascending: true }),
          ])

          if (isCancelled?.()) return

          if (sheetRes.error || !sheetRes.data) {
            setErrorMsg(sheetRes.error?.message ?? 'Daily sheet not found.')
            return
          }

          const s = sheetRes.data as DailySheet
          setSheetDate(s.sheet_date)
          setDriverName(s.driver_name ?? '')
          setConductorName(s.conductor_name ?? '')
          setCleanerName(s.cleaner_name ?? '')
          setOthersNote(s.others_note ?? '')
          setAmounts({
            driverWage: s.driver_wage ? String(s.driver_wage) : '',
            conductorWage: s.conductor_wage ? String(s.conductor_wage) : '',
            cleanerWage: s.cleaner_wage ? String(s.cleaner_wage) : '',
            diesel: s.diesel ? String(s.diesel) : '',
            oilGrease: s.oil_grease ? String(s.oil_grease) : '',
            tyre: s.tyre ? String(s.tyre) : '',
            spareParts: s.spare_parts ? String(s.spare_parts) : '',
            workshop: s.workshop ? String(s.workshop) : '',
            standFee: String(s.stand_fee ?? 55),
            washing: s.washing ? String(s.washing) : '',
            othersAmount: s.others_amount ? String(s.others_amount) : '',
            collection: s.collection ? String(s.collection) : '',
          })
          setCustomRows(
            ((customRes.data ?? []) as DailySheetCustomField[]).map((item, idx) => ({
              localId: item.id ?? `cf-${idx}`,
              label: item.label,
              amount: String(item.amount),
            }))
          )
        } else {
          // New sheet: prefill Driver, Conductor, Cleaner from most recent prior sheet
          const { data: latest } = await supabase
            .from('daily_sheets')
            .select('driver_name, conductor_name, cleaner_name')
            .eq('bus_id', busId)
            .order('sheet_date', { ascending: false })
            .limit(1)
            .maybeSingle()

          if (isCancelled?.()) return
          if (latest) {
            setDriverName(latest.driver_name ?? '')
            setConductorName(latest.conductor_name ?? '')
            setCleanerName(latest.cleaner_name ?? '')
          }
        }
      } finally {
        if (!isCancelled?.()) setLoading(false)
      }
    },
    [busId, sheetId]
  )

  useEffect(() => {
    let cancelled = false
    setIsEditing(!sheetId)
    void loadSheetData(() => cancelled)
    return () => {
      cancelled = true
    }
  }, [loadSheetData, sheetId])

  const parsedAmounts = useMemo(
    () => ({
      driver_wage: parseAmount(amounts.driverWage),
      conductor_wage: parseAmount(amounts.conductorWage),
      cleaner_wage: parseAmount(amounts.cleanerWage),
      diesel: parseAmount(amounts.diesel),
      oil_grease: parseAmount(amounts.oilGrease),
      tyre: parseAmount(amounts.tyre),
      spare_parts: parseAmount(amounts.spareParts),
      workshop: parseAmount(amounts.workshop),
      stand_fee: parseAmount(amounts.standFee),
      washing: parseAmount(amounts.washing),
      others_amount: parseAmount(amounts.othersAmount),
      collection: parseAmount(amounts.collection),
    }),
    [amounts]
  )

  const parsedCustomFields = useMemo(
    () =>
      customRows.map((row) => ({
        label: row.label,
        amount: parseAmount(row.amount),
      })),
    [customRows]
  )

  const totals = useMemo(
    () => computeSheetTotals(parsedAmounts, parsedCustomFields),
    [parsedAmounts, parsedCustomFields]
  )

  const hasEnteredCollection = amounts.collection.trim() !== '' || isEdit

  const warnings = useMemo(() => {
    const all = getSheetWarnings(parsedAmounts.stand_fee, totals.balance)
    return hasEnteredCollection
      ? all
      : all.filter((w) => w.code !== 'negative_balance')
  }, [hasEnteredCollection, parsedAmounts.stand_fee, totals.balance])

  const updateAmount = (key: NumericFieldKey, val: string) => {
    setAmounts((prev) => ({ ...prev, [key]: val }))
  }

  const handleNumericKeyDown = (
    key: NumericFieldKey,
    e: KeyboardEvent<HTMLInputElement>
  ) => {
    if (e.key !== 'Enter') return
    e.preventDefault()
    const idx = NUMERIC_FIELD_ORDER.indexOf(key)
    const nextKey = NUMERIC_FIELD_ORDER[idx + 1]
    if (nextKey) {
      inputRefs.current[nextKey]?.focus()
      inputRefs.current[nextKey]?.select()
    }
  }

  const addCustomRow = () => {
    setCustomRows((prev) => [
      ...prev,
      { localId: `new-${Date.now()}-${prev.length}`, label: '', amount: '' },
    ])
  }

  const updateCustomRow = (localId: string, field: 'label' | 'amount', value: string) => {
    setCustomRows((prev) =>
      prev.map((row) => (row.localId === localId ? { ...row, [field]: value } : row))
    )
  }

  const removeCustomRow = (localId: string) => {
    setCustomRows((prev) => prev.filter((row) => row.localId !== localId))
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!busId) return
    setErrorMsg(null)
    setDuplicateSheetId(null)
    setSavedToast(null)

    if (isManager && !isDateInCurrentISTMonth(sheetDate)) {
      setErrorMsg('Managers can only save daily sheets for the current calendar month.')
      return
    }

    setSaving(true)
    try {
      const savedId = await saveDailySheet({
        sheetId: sheetId ?? null,
        busId,
        sheetDate,
        driverName,
        conductorName,
        cleanerName,
        driverWage: parsedAmounts.driver_wage,
        conductorWage: parsedAmounts.conductor_wage,
        cleanerWage: parsedAmounts.cleaner_wage,
        diesel: parsedAmounts.diesel,
        oilGrease: parsedAmounts.oil_grease,
        tyre: parsedAmounts.tyre,
        spareParts: parsedAmounts.spare_parts,
        workshop: parsedAmounts.workshop,
        standFee: parsedAmounts.stand_fee,
        washing: parsedAmounts.washing,
        othersAmount: parsedAmounts.others_amount,
        othersNote,
        collection: parsedAmounts.collection,
        customFields: parsedCustomFields,
      })

      setSavedToast(`Saved sheet for ${formatDisplayDate(sheetDate)}.`)
      setIsEditing(false)
      if (!isEdit) {
        navigate(`/buses/${busId}/sheets/${savedId}`, { replace: true })
      }
    } catch (err) {
      const msg =
        err instanceof DuplicateSheetDateError
          ? `A sheet already exists for ${formatDisplayDate(sheetDate)} on this bus.`
          : err instanceof Error
            ? err.message
            : 'Failed to save sheet.'
      if (err instanceof DuplicateSheetDateError) {
        setDuplicateSheetId(err.existingSheetId)
      }
      setErrorMsg(msg)
      void logAppError({
        module: 'Daily Sheet',
        errorMessage: msg,
        submittedInput: {
          busId,
          sheetDate,
          driverName,
          conductorName,
          cleanerName,
          collection: parsedAmounts.collection,
          diesel: parsedAmounts.diesel,
          standFee: parsedAmounts.stand_fee,
          customFields: parsedCustomFields,
        },
      })
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteSheet = async () => {
    if (!busId || !sheetId) return
    setDeleting(true)
    setErrorMsg(null)
    try {
      const { error } = await supabase
        .from('daily_sheets')
        .delete()
        .eq('id', sheetId)
        .eq('bus_id', busId)
      if (error) {
        setErrorMsg(error.message)
        setDeleteModalOpen(false)
        return
      }
      navigate(`/buses/${busId}/sheets`, { replace: true })
    } finally {
      setDeleting(false)
    }
  }

  const handleCancelEdit = async () => {
    setSavedToast(null)
    await loadSheetData()
    setIsEditing(false)
  }

  const handleExportPdf = async () => {
    if (!bus) return
    setExportingPdf(true)
    try {
      await downloadSingleSheetPdf({
        bus,
        sheetDate,
        driverName,
        conductorName,
        cleanerName,
        driverWage: parsedAmounts.driver_wage,
        conductorWage: parsedAmounts.conductor_wage,
        cleanerWage: parsedAmounts.cleaner_wage,
        diesel: parsedAmounts.diesel,
        oilGrease: parsedAmounts.oil_grease,
        tyre: parsedAmounts.tyre,
        spareParts: parsedAmounts.spare_parts,
        workshop: parsedAmounts.workshop,
        standFee: parsedAmounts.stand_fee,
        washing: parsedAmounts.washing,
        othersAmount: parsedAmounts.others_amount,
        othersNote,
        collection: parsedAmounts.collection,
        batha: totals.batha,
        expense: totals.expense,
        balance: totals.balance,
        customFields: parsedCustomFields,
      })
    } finally {
      setExportingPdf(false)
    }
  }

  if (loading) {
    return (
      <div className="max-w-3xl space-y-4">
        <div className="h-10 w-64 rounded bg-white border border-slate-200 animate-pulse" />
        <div className="h-96 rounded-lg bg-white border border-slate-200 animate-pulse" />
      </div>
    )
  }

  return (
    <form onSubmit={handleSubmit} className="max-w-3xl space-y-5 pb-24">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-semibold text-slate-900 tracking-tight">
              {!isEdit ? 'New Daily Sheet' : isEditing ? 'Edit Daily Sheet' : 'Saved Daily Sheet'}
            </h1>
            {bus && (
              <span className="text-xs font-semibold px-2.5 py-0.5 rounded bg-slate-900 text-white">
                {bus.registration_number}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Press Enter on any amount field to advance to the next field.
          </p>
        </div>
        <div className="flex items-center gap-3 self-start sm:self-auto">
          <button
            type="button"
            disabled={exportingPdf || !bus}
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#cbd6d1] bg-white px-3 py-1.5 text-xs font-semibold text-[#0d2621] hover:bg-[#ebf1ee] disabled:opacity-50 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            <span>{exportingPdf ? 'Exporting…' : 'Export PDF'}</span>
          </button>
          <Link
            to={`/buses/${busId}/sheets`}
            className="text-xs font-medium text-slate-600 hover:text-slate-900 underline"
          >
            ← Back to Sheets
          </Link>
        </div>
      </div>

      {savedToast && (
        <WarningBanner
          tone="success"
          action={
            isEdit ? (
              <div className="flex flex-wrap items-center gap-2">
                {!isEditing && (
                  <button
                    type="button"
                    onClick={() => {
                      setSavedToast(null)
                      setIsEditing(true)
                    }}
                    className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-white px-2.5 py-1 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 cursor-pointer"
                  >
                    <Pencil className="h-3 w-3" />
                    <span>Edit</span>
                  </button>
                )}
                {isOwner && (
                  <button
                    type="button"
                    onClick={() => setDeleteModalOpen(true)}
                    className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-white px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-50 cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3" />
                    <span>Delete</span>
                  </button>
                )}
              </div>
            ) : undefined
          }
        >
          {savedToast}
        </WarningBanner>
      )}

      {errorMsg && (
        <WarningBanner
          tone="error"
          action={
            duplicateSheetId ? (
              <button
                type="button"
                onClick={() => navigate(`/buses/${busId}/sheets/${duplicateSheetId}`)}
                className="rounded bg-red-700 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-red-800 cursor-pointer"
              >
                Open existing sheet
              </button>
            ) : undefined
          }
        >
          {errorMsg}
        </WarningBanner>
      )}

      {/* Header: Read-only Bus + Date + Crew */}
      <fieldset disabled={!isEditing} className="space-y-5 disabled:opacity-95">
      <div className="bg-white border border-slate-200 rounded-lg p-4 sm:p-5 space-y-4">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
          Sheet Header
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Bus No
            </label>
            <input
              type="text"
              readOnly
              value={bus?.registration_number ?? ''}
              className="w-full rounded-md border border-slate-200 bg-slate-100 px-3 py-2 text-sm font-medium text-slate-700"
            />
          </div>
          <div>
            <label htmlFor="sheet-date" className="block text-xs font-medium text-slate-700 mb-1">
              Date *
            </label>
            <input
              id="sheet-date"
              type="date"
              required
              value={sheetDate}
              min={isManager ? currentMonthBounds.start : undefined}
              max={isManager ? currentMonthBounds.end : undefined}
              onChange={(e) => setSheetDate(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label htmlFor="driver-name" className="block text-xs font-medium text-slate-700 mb-1">
              Driver
            </label>
            <input
              id="driver-name"
              type="text"
              value={driverName}
              onChange={(e) => setDriverName(e.target.value)}
              placeholder="Driver name"
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="conductor-name" className="block text-xs font-medium text-slate-700 mb-1">
              Conductor
            </label>
            <input
              id="conductor-name"
              type="text"
              value={conductorName}
              onChange={(e) => setConductorName(e.target.value)}
              placeholder="Conductor name"
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="cleaner-name" className="block text-xs font-medium text-slate-700 mb-1">
              Cleaner
            </label>
            <input
              id="cleaner-name"
              type="text"
              value={cleanerName}
              onChange={(e) => setCleanerName(e.target.value)}
              placeholder="Cleaner name"
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Crew Wages & Batha */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Crew Wages (Batha)
          </h2>
          <span className="text-xs font-semibold text-slate-900 tabular-nums">
            Batha: {formatINR(totals.batha)}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {(
            [
              ['driverWage', 'Driver wage'],
              ['conductorWage', 'Conductor wage'],
              ['cleanerWage', 'Cleaner wage'],
            ] as const
          ).map(([key, label]) => (
            <AmountInput
              key={key}
              id={key}
              label={label}
              value={amounts[key]}
              onChange={(v) => updateAmount(key, v)}
              onKeyDown={(e) => handleNumericKeyDown(key, e)}
              inputRef={(el) => {
                inputRefs.current[key] = el
              }}
            />
          ))}
        </div>
      </div>

      {/* Daily Expenses & Collection */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 sm:p-5 space-y-4">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
          Expenses & Collection
        </h2>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {(
            [
              ['diesel', 'Diesel'],
              ['oilGrease', 'Oil / Grease'],
              ['tyre', 'Tyre'],
              ['spareParts', 'Spare Parts'],
              ['workshop', 'Workshop'],
              ['standFee', 'Stand Fee'],
              ['washing', 'Washing'],
              ['othersAmount', 'Others'],
            ] as const
          ).map(([key, label]) => (
            <AmountInput
              key={key}
              id={key}
              label={label}
              value={amounts[key]}
              onChange={(v) => updateAmount(key, v)}
              onKeyDown={(e) => handleNumericKeyDown(key, e)}
              inputRef={(el) => {
                inputRefs.current[key] = el
              }}
            />
          ))}

          <div>
            <label htmlFor="othersNote" className="block text-xs font-medium text-slate-700 mb-1">
              Others note (optional)
            </label>
            <input
              id="othersNote"
              type="text"
              value={othersNote}
              onChange={(e) => setOthersNote(e.target.value)}
              placeholder="Note for others"
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
            />
          </div>
        </div>

        <div className="pt-3 border-t border-slate-100">
          <div className="max-w-xs">
            <AmountInput
              id="collection"
              label="Collection (Total Fare)"
              value={amounts.collection}
              onChange={(v) => updateAmount('collection', v)}
              onKeyDown={(e) => handleNumericKeyDown('collection', e)}
              inputRef={(el) => {
                inputRefs.current.collection = el
              }}
              highlight
            />
          </div>
        </div>
      </div>

      {/* Custom Fields ("Add extra") */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 sm:p-5 space-y-3">
        <div className="flex items-start sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Extra Line Items (Optional)
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              One-off expenses like Toll, Fine, or Donation — added to Expense total.
            </p>
          </div>
          <button
            type="button"
            onClick={addCustomRow}
            className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add item</span>
          </button>
        </div>

        {customRows.length > 0 && (
          <div className="space-y-2 pt-1">
            {customRows.map((row, idx) => (
              <div key={row.localId} className="flex items-center gap-2 min-w-0">
                <input
                  type="text"
                  value={row.label}
                  onChange={(e) => updateCustomRow(row.localId, 'label', e.target.value)}
                  placeholder={`Item ${idx + 1} label (e.g. Toll)`}
                  aria-label={`Extra item ${idx + 1} label`}
                  className="min-w-0 flex-1 rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
                />
                <input
                  type="number"
                  step="0.01"
                  inputMode="decimal"
                  value={row.amount}
                  onChange={(e) => updateCustomRow(row.localId, 'amount', e.target.value)}
                  placeholder="0"
                  aria-label={`Extra item ${idx + 1} amount`}
                  className="w-24 sm:w-36 shrink-0 rounded-md border border-slate-300 px-2.5 sm:px-3 py-2 text-right text-sm tabular-nums focus:border-slate-900 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => removeCustomRow(row.localId)}
                  aria-label={`Remove extra item ${idx + 1}`}
                  className="shrink-0 rounded-md p-2 text-slate-400 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
      </fieldset>

      {/* Non-blocking Warnings */}
      {warnings.length > 0 && (
        <div className="space-y-2">
          {warnings.map((w) => (
            <WarningBanner key={w.code} tone="warning">
              {w.message}
            </WarningBanner>
          ))}
        </div>
      )}

      {/* Sticky Live Totals + Save Bar */}
      <div className="sticky bottom-16 lg:bottom-4 z-20 bg-white border border-slate-300 rounded-lg shadow-md px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="grid grid-cols-3 gap-4 text-xs">
          <div>
            <p className="text-slate-500">Batha</p>
            <p className="text-sm font-semibold tabular-nums text-slate-900">
              {formatINR(totals.batha)}
            </p>
          </div>
          <div>
            <p className="text-slate-500">Expense</p>
            <p className="text-sm font-semibold tabular-nums text-slate-900">
              {formatINR(totals.expense)}
            </p>
          </div>
          <div>
            <p className="text-slate-500">Balance</p>
            <p
              className={`text-sm font-bold tabular-nums ${
                totals.balance < 0 ? 'text-red-700' : 'text-emerald-700'
              }`}
            >
              {formatINR(totals.balance)}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2">
          {!isEdit ? (
            <button
              type="submit"
              disabled={saving}
              className="rounded-md bg-slate-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Saving…' : 'Save Sheet'}
            </button>
          ) : isEditing ? (
            <>
              <button
                type="button"
                disabled={saving}
                onClick={handleCancelEdit}
                className="rounded-md border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
              >
                Cancel
              </button>
              {isOwner && (
                <button
                  type="button"
                  disabled={saving || deleting}
                  onClick={() => setDeleteModalOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-red-200 bg-white px-3.5 py-2.5 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50 cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                  <span>Delete</span>
                </button>
              )}
              <button
                type="submit"
                disabled={saving}
                className="rounded-md bg-slate-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
              >
                {saving ? 'Saving…' : 'Save Changes'}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  setSavedToast(null)
                  setIsEditing(true)
                }}
                className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-slate-800 cursor-pointer"
              >
                <Pencil className="h-4 w-4" />
                <span>Edit</span>
              </button>
              {isOwner && (
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => setDeleteModalOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-red-200 bg-white px-4 py-2.5 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50 cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                  <span>Delete</span>
                </button>
              )}
            </>
          )}
        </div>
      </div>

      <ConfirmModal
        open={deleteModalOpen}
        title={`Delete sheet for ${formatDisplayDate(sheetDate)}?`}
        description="This permanently removes the daily sheet and its extra line items."
        confirmLabel="Delete sheet"
        destructive
        busy={deleting}
        onConfirm={handleDeleteSheet}
        onCancel={() => setDeleteModalOpen(false)}
      />
    </form>
  )
}

function AmountInput({
  id,
  label,
  value,
  onChange,
  onKeyDown,
  inputRef,
  highlight = false,
}: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  onKeyDown: (e: KeyboardEvent<HTMLInputElement>) => void
  inputRef: (el: HTMLInputElement | null) => void
  highlight?: boolean
}) {
  return (
    <div>
      <label
        htmlFor={id}
        className={`block text-xs font-medium mb-1 ${
          highlight ? 'text-slate-900 font-semibold' : 'text-slate-700'
        }`}
      >
        {label}
      </label>
      <input
        ref={inputRef}
        id={id}
        type="number"
        step="0.01"
        inputMode="decimal"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKeyDown}
        onWheel={(e) => e.currentTarget.blur()}
        placeholder="0"
        className={`w-full rounded-md border px-3 py-2 text-right text-sm tabular-nums focus:outline-none ${
          highlight
            ? 'border-slate-900 bg-slate-50 font-semibold text-slate-900 focus:ring-1 focus:ring-slate-900'
            : 'border-slate-300 text-slate-900 focus:border-slate-900'
        }`}
      />
    </div>
  )
}
