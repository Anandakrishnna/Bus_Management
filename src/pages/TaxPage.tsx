import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { useParams } from 'react-router-dom'
import { CalendarPlus, CheckCircle2, ReceiptIndianRupee } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { supabase } from '../lib/supabase'
import type { BusTaxRecord } from '../types/database'
import { formatDisplayDate, formatINR, getTodayIST, daysBetween } from '../lib/format'
import {
  classifyTaxStatus,
  getNextTaxGenerationYear,
  getQuarterlyTaxDatesForYear,
} from '../lib/businessModules'
import { EmptyState, StatCard, WarningBanner } from '../components/ui'

export function TaxPage() {
  const { busId } = useParams<{ busId: string }>()
  const { buses } = useAuth()
  const bus = buses.find((b) => b.id === busId)

  const todayIST = getTodayIST()
  const currentYearIST = Number(todayIST.slice(0, 4))

  const [records, setRecords] = useState<BusTaxRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [generating, setGenerating] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [toastMsg, setToastMsg] = useState<string | null>(null)

  // Modal / inline edit state
  const [editing, setEditing] = useState<BusTaxRecord | null>(null)
  const [editAmount, setEditAmount] = useState('')
  const [editStatus, setEditStatus] = useState<'pending' | 'paid'>('pending')
  const [editPaidDate, setEditPaidDate] = useState('')
  const [editNotes, setEditNotes] = useState('')
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  const loadRecords = useCallback(async () => {
    if (!busId) return
    setLoading(true)
    setErrorMsg(null)
    try {
      const { data, error } = await supabase
        .from('bus_tax_records')
        .select('*')
        .eq('bus_id', busId)
        .order('due_date', { ascending: true })

      if (error) {
        setErrorMsg(error.message)
        return
      }
      setRecords((data ?? []) as BusTaxRecord[])
    } finally {
      setLoading(false)
    }
  }, [busId])

  useEffect(() => {
    void loadRecords()
  }, [loadRecords])

  const nextGenerationYear = useMemo(
    () =>
      getNextTaxGenerationYear(
        records.map((r) => r.due_date),
        currentYearIST
      ),
    [records, currentYearIST]
  )

  const stats = useMemo(() => {
    let totalPaid = 0
    let pendingCount = 0
    let overdueCount = 0
    let nextDue: string | null = null

    for (const r of records) {
      if (r.status === 'paid') {
        totalPaid += Number(r.amount) || 0
      } else {
        pendingCount += 1
        const { badge } = classifyTaxStatus(r, todayIST)
        if (badge === 'overdue') overdueCount += 1
        if (!nextDue || r.due_date < nextDue) nextDue = r.due_date
      }
    }

    return { totalPaid, pendingCount, overdueCount, nextDue }
  }, [records, todayIST])

  const handleGenerateYear = async () => {
    if (!busId) return
    setGenerating(true)
    setErrorMsg(null)
    setToastMsg(null)
    try {
      const dueDates = getQuarterlyTaxDatesForYear(nextGenerationYear)
      const { error } = await supabase.from('bus_tax_records').upsert(
        dueDates.map((due_date) => ({
          bus_id: busId,
          due_date,
          status: 'pending' as const,
        })),
        { onConflict: 'bus_id,due_date', ignoreDuplicates: true }
      )
      if (error) {
        setErrorMsg(error.message)
        return
      }
      setToastMsg(`Generated quarterly tax dates for ${nextGenerationYear}.`)
      await loadRecords()
    } finally {
      setGenerating(false)
    }
  }

  const openEdit = (record: BusTaxRecord, defaultToPaid = false) => {
    const nextStatus = defaultToPaid ? 'paid' : record.status
    setEditing(record)
    setEditAmount(record.amount != null ? String(record.amount) : '')
    setEditStatus(nextStatus)
    setEditPaidDate(record.paid_date ?? (nextStatus === 'paid' ? todayIST : ''))
    setEditNotes(record.notes ?? '')
    setFormError(null)
  }

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault()
    if (!editing) return
    setFormError(null)
    setToastMsg(null)

    if (editStatus === 'paid' && !editPaidDate) {
      setFormError('Paid date is required when marking a tax record as Paid.')
      return
    }

    const parsedAmount = editAmount.trim() === '' ? null : Number.parseFloat(editAmount)
    if (parsedAmount !== null && (!Number.isFinite(parsedAmount) || parsedAmount < 0)) {
      setFormError('Enter a valid non-negative tax amount.')
      return
    }

    setSaving(true)
    try {
      const { error } = await supabase
        .from('bus_tax_records')
        .update({
          amount: parsedAmount,
          status: editStatus,
          paid_date: editStatus === 'paid' ? editPaidDate : null,
          notes: editNotes.trim() || null,
        })
        .eq('id', editing.id)

      if (error) {
        setFormError(error.message)
        return
      }
      setEditing(null)
      setToastMsg(`Updated tax record for ${formatDisplayDate(editing.due_date)}.`)
      await loadRecords()
    } finally {
      setSaving(false)
    }
  }

  const attentionTaxes = useMemo(
    () =>
      records.filter((r) => r.status === 'pending' && daysBetween(todayIST, r.due_date) <= 30),
    [records, todayIST]
  )

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-semibold text-slate-900 tracking-tight">
              Quarterly Tax
            </h1>
            {bus && (
              <span className="text-xs font-medium px-2 py-0.5 rounded bg-slate-200 text-slate-800">
                {bus.registration_number}
              </span>
            )}
          </div>
          <p className="text-sm text-slate-500 mt-0.5">
            Kerala private bus quarterly tax due dates: Feb 14, May 14, Aug 14, Nov 14.
          </p>
        </div>

        <button
          type="button"
          onClick={handleGenerateYear}
          disabled={generating}
          className="inline-flex items-center justify-center gap-1.5 rounded-md bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
        >
          <CalendarPlus className="h-4 w-4" />
          <span>
            {generating ? 'Generating…' : `Generate ${nextGenerationYear} Tax Dates`}
          </span>
        </button>
      </div>

      {toastMsg && <WarningBanner tone="success">{toastMsg}</WarningBanner>}
      {errorMsg && <WarningBanner tone="error">{errorMsg}</WarningBanner>}

      {attentionTaxes.map((tax) => {
        const diff = daysBetween(todayIST, tax.due_date)
        return (
          <WarningBanner key={tax.id} tone={diff < 0 ? 'error' : 'warning'}>
            Quarterly Tax due {formatDisplayDate(tax.due_date)}{' '}
            {diff < 0 ? `(overdue by ${Math.abs(diff)} days)` : diff === 0 ? '(due today)' : `(in ${diff} days)`}.
          </WarningBanner>
        )
      })}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <StatCard label="Total Tax Paid" value={formatINR(stats.totalPaid)} />
        <StatCard label="Pending Quarters" value={stats.pendingCount} />
        <StatCard
          label="Overdue"
          value={stats.overdueCount}
          tone={stats.overdueCount > 0 ? 'negative' : 'neutral'}
        />
        <StatCard
          label="Next Unpaid Due"
          value={stats.nextDue ? formatDisplayDate(stats.nextDue) : 'All paid'}
        />
      </div>

      {/* Inline Edit Panel */}
      {editing && (
        <form
          onSubmit={handleSaveEdit}
          className="bg-white border border-slate-300 rounded-lg p-5 space-y-4 shadow-xs"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">
              Update Tax — Due {formatDisplayDate(editing.due_date)}
            </h2>
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="text-xs text-slate-500 hover:text-slate-900 underline cursor-pointer"
            >
              Cancel
            </button>
          </div>

          {formError && <WarningBanner tone="error">{formError}</WarningBanner>}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="tax-amount" className="block text-xs font-medium text-slate-700 mb-1">
                Amount (₹)
              </label>
              <input
                id="tax-amount"
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                value={editAmount}
                onChange={(e) => setEditAmount(e.target.value)}
                onWheel={(e) => e.currentTarget.blur()}
                placeholder="0"
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-right text-sm tabular-nums focus:border-slate-900 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="tax-status" className="block text-xs font-medium text-slate-700 mb-1">
                Status
              </label>
              <select
                id="tax-status"
                value={editStatus}
                onChange={(e) => {
                  const val = e.target.value as 'pending' | 'paid'
                  setEditStatus(val)
                  if (val === 'paid' && !editPaidDate) {
                    setEditPaidDate(todayIST)
                  }
                }}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
              >
                <option value="pending">Pending</option>
                <option value="paid">Paid</option>
              </select>
            </div>

            <div>
              <label htmlFor="tax-paid-date" className="block text-xs font-medium text-slate-700 mb-1">
                Paid Date {editStatus === 'paid' && '*'}
              </label>
              <input
                id="tax-paid-date"
                type="date"
                required={editStatus === 'paid'}
                disabled={editStatus !== 'paid'}
                value={editPaidDate}
                onChange={(e) => setEditPaidDate(e.target.value)}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100 focus:border-slate-900 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="tax-notes" className="block text-xs font-medium text-slate-700 mb-1">
              Notes (optional)
            </label>
            <input
              id="tax-notes"
              type="text"
              value={editNotes}
              onChange={(e) => setEditNotes(e.target.value)}
              placeholder="Receipt number or remarks"
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-md bg-slate-900 px-4 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Saving…' : 'Save Tax Record'}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="space-y-2">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-14 rounded-lg bg-white border border-slate-200 animate-pulse" />
          ))}
        </div>
      ) : records.length === 0 ? (
        <EmptyState
          icon={<ReceiptIndianRupee className="h-8 w-8" />}
          title="No tax records yet"
          description="Generate the quarterly tax dates (Feb 14, May 14, Aug 14, Nov 14) for this bus."
          action={
            <button
              type="button"
              onClick={handleGenerateYear}
              className="rounded-md bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 cursor-pointer"
            >
              Generate {nextGenerationYear} Tax Dates
            </button>
          }
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-4">Due Date</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 px-4">Paid Date</th>
                  <th className="py-3 px-4">Notes</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {records.map((r) => {
                  const { badge, daysDiff } = classifyTaxStatus(r, todayIST)
                  return (
                    <tr key={r.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-medium text-slate-900 whitespace-nowrap">
                        {formatDisplayDate(r.due_date)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {badge === 'paid' && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded bg-emerald-50 text-emerald-700">
                            <CheckCircle2 className="h-3 w-3" />
                            Paid
                          </span>
                        )}
                        {badge === 'overdue' && (
                          <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-red-50 text-red-700">
                            Overdue ({Math.abs(daysDiff)}d)
                          </span>
                        )}
                        {badge === 'due_soon' && (
                          <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-amber-50 text-amber-800">
                            Due in {daysDiff}d
                          </span>
                        )}
                        {badge === 'upcoming' && (
                          <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                            Pending
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums text-slate-900">
                        {r.amount != null ? formatINR(Number(r.amount)) : '—'}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                        {r.paid_date ? formatDisplayDate(r.paid_date) : '—'}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 max-w-xs truncate">
                        {r.notes || '—'}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2.5">
                          {r.status !== 'paid' && (
                            <button
                              type="button"
                              onClick={() => openEdit(r, true)}
                              className="text-xs font-medium text-emerald-700 hover:text-emerald-900 underline cursor-pointer"
                            >
                              Mark Paid
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openEdit(r, false)}
                            className="text-xs font-medium text-slate-700 hover:text-slate-900 underline cursor-pointer"
                          >
                            Edit
                          </button>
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
    </div>
  )
}
