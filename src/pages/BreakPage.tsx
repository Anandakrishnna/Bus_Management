import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { useParams } from 'react-router-dom'
import { CalendarClock, CheckCircle2, Pencil, Plus, Store, Trash2, Wrench } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { logAppError } from '../lib/errorLogger'
import { supabase } from '../lib/supabase'
import { useRealtimeRefresh } from '../lib/useRealtimeRefresh'
import type { BusBreakExpense } from '../types/database'
import {
  daysBetween,
  formatDisplayDate,
  formatINR,
  getCurrentMonthIST,
  getMonthDateBounds,
  getTodayIST,
} from '../lib/format'
import { ConfirmModal, EmptyState, StatCard, WarningBanner } from '../components/ui'

const WORK_TYPE_PRESETS = [
  'Brake Lining & Drum',
  'Body Patching & Painting',
  'Fitness / Test Prep',
  'Suspension & Leaf Spring',
  'Electrical & Lights',
  'Steering & Alignment',
  'Seat & Upholstery',
  'Welding & Chassis',
]

export function BreakPage() {
  const { busId } = useParams<{ busId: string }>()
  const { buses, refreshMemberships } = useAuth()
  const bus = buses.find((b) => b.id === busId)
  const todayIST = getTodayIST()
  const currentMonthIST = getCurrentMonthIST()

  // Break schedule option state
  const [brakeDate, setBrakeDate] = useState(bus?.brake_date ?? '')
  const [savingBreakDate, setSavingBreakDate] = useState(false)
  const [breakOptMsg, setBreakOptMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(
    null
  )

  // Expense list & filter state
  const [monthFilter, setMonthFilter] = useState(currentMonthIST)
  const [showAllMonths, setShowAllMonths] = useState(true)
  const [expenses, setExpenses] = useState<BusBreakExpense[]>([])
  const [loading, setLoading] = useState(true)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [toastMsg, setToastMsg] = useState<string | null>(null)

  // Expense entry form state
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [expenseDate, setExpenseDate] = useState(todayIST)
  const [workType, setWorkType] = useState('')
  const [amount, setAmount] = useState('')
  const [shopName, setShopName] = useState('')
  const [notes, setNotes] = useState('')
  const [saving, setSaving] = useState(false)

  // Delete confirmation
  const [deleteTarget, setDeleteTarget] = useState<BusBreakExpense | null>(null)
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    setBrakeDate(bus?.brake_date ?? '')
  }, [bus?.brake_date])

  const loadExpenses = useCallback(async () => {
    if (!busId) return
    setLoading(true)
    setErrorMsg(null)
    try {
      let query = supabase
        .from('bus_break_expenses')
        .select('*')
        .eq('bus_id', busId)
        .order('expense_date', { ascending: false })
        .order('created_at', { ascending: false })

      if (!showAllMonths && monthFilter) {
        const { start, end } = getMonthDateBounds(monthFilter)
        query = query.gte('expense_date', start).lte('expense_date', end)
      }

      const { data, error } = await query
      if (error) {
        setErrorMsg(error.message)
        return
      }
      setExpenses((data ?? []) as BusBreakExpense[])
    } finally {
      setLoading(false)
    }
  }, [busId, monthFilter, showAllMonths])

  useEffect(() => {
    void loadExpenses()
  }, [loadExpenses])

  useRealtimeRefresh(`break-${busId ?? 'none'}`, Boolean(busId), loadExpenses)

  const brakeDiff = bus?.brake_date ? daysBetween(todayIST, bus.brake_date) : null

  const summary = useMemo(() => {
    const totalAmount = Math.round(
      expenses.reduce((sum, item) => sum + (Number(item.amount) || 0), 0) * 100
    ) / 100
    const uniqueShops = Array.from(
      new Set(expenses.map((e) => e.shop_name.trim()).filter(Boolean))
    )
    return {
      totalAmount,
      count: expenses.length,
      shopsCount: uniqueShops.length,
      recentShops: uniqueShops.slice(0, 6),
    }
  }, [expenses])

  const handleSaveBreakDate = async (e: FormEvent) => {
    e.preventDefault()
    if (!busId) return
    setBreakOptMsg(null)
    setSavingBreakDate(true)
    try {
      const { error } = await supabase
        .from('buses')
        .update({ brake_date: brakeDate || null })
        .eq('id', busId)

      if (error) {
        setBreakOptMsg({ tone: 'error', text: error.message })
        return
      }
      await refreshMemberships()
      setBreakOptMsg({ tone: 'success', text: 'Annual Break date updated.' })
    } finally {
      setSavingBreakDate(false)
    }
  }

  const openAddForm = () => {
    setEditingId(null)
    setExpenseDate(todayIST)
    setWorkType('')
    setAmount('')
    setShopName('')
    setNotes('')
    setShowForm(true)
    setErrorMsg(null)
    setToastMsg(null)
  }

  const openEditForm = (row: BusBreakExpense) => {
    setEditingId(row.id)
    setExpenseDate(row.expense_date)
    setWorkType(row.work_type)
    setAmount(String(row.amount))
    setShopName(row.shop_name)
    setNotes(row.notes ?? '')
    setShowForm(true)
    setErrorMsg(null)
    setToastMsg(null)
  }

  const handleSaveExpense = async (e: FormEvent) => {
    e.preventDefault()
    if (!busId) return
    setErrorMsg(null)
    setToastMsg(null)

    const trimmedWork = workType.trim()
    const trimmedShop = shopName.trim()
    const parsedAmount = Number.parseFloat(amount)

    if (!trimmedWork) {
      setErrorMsg('Please enter the type of work done.')
      return
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount < 0) {
      setErrorMsg('Enter a valid expense amount (0 or higher).')
      return
    }
    if (!trimmedShop) {
      setErrorMsg('Please enter the shop or workshop name.')
      return
    }

    setSaving(true)
    const payload = {
      bus_id: busId,
      expense_date: expenseDate,
      work_type: trimmedWork,
      amount: Math.round(parsedAmount * 100) / 100,
      shop_name: trimmedShop,
      notes: notes.trim() || null,
    }

    try {
      if (editingId) {
        const { error } = await supabase
          .from('bus_break_expenses')
          .update(payload)
          .eq('id', editingId)
        if (error) {
          setErrorMsg(error.message)
          void logAppError({
            module: 'Break Expense',
            errorMessage: error.message,
            submittedInput: payload,
          })
          return
        }
        setToastMsg('Break expense updated.')
      } else {
        const { error } = await supabase.from('bus_break_expenses').insert(payload)
        if (error) {
          setErrorMsg(error.message)
          void logAppError({
            module: 'Break Expense',
            errorMessage: error.message,
            submittedInput: payload,
          })
          return
        }
        setToastMsg('Break expense logged.')
      }

      setShowForm(false)
      setEditingId(null)
      await loadExpenses()
    } finally {
      setSaving(false)
    }
  }

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      const { error } = await supabase
        .from('bus_break_expenses')
        .delete()
        .eq('id', deleteTarget.id)
      if (error) {
        setErrorMsg(error.message)
        return
      }
      setDeleteTarget(null)
      setToastMsg('Break expense deleted.')
      await loadExpenses()
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <p className="eyebrow mb-0.5">{bus?.registration_number ?? 'Bus'} · Annual Break</p>
          <h1 className="text-2xl sm:text-[26px] font-bold text-[#0d2621] tracking-tight">
            Break Options &amp; Expense Entry
          </h1>
          <p className="text-xs text-[#60746d] mt-0.5">
            Manage annual break date schedule and track work done, expense, and shop details.
          </p>
        </div>

        <button
          type="button"
          onClick={openAddForm}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#0d2621] px-4 py-2 text-xs font-semibold text-white hover:bg-[#163830] shadow-xs transition-colors cursor-pointer self-start sm:self-auto"
        >
          <Plus className="h-4 w-4" />
          <span>Add Break Expense</span>
        </button>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label={showAllMonths ? 'Total Break Expenses' : `Break Expenses (${monthFilter})`}
          value={formatINR(summary.totalAmount)}
          subtext={`${summary.count} work ${summary.count === 1 ? 'entry' : 'entries'}`}
          tone={summary.totalAmount > 0 ? 'warning' : 'neutral'}
        />
        <StatCard
          label="Annual Break Date"
          value={bus?.brake_date ? formatDisplayDate(bus.brake_date) : 'Not set'}
          subtext={
            brakeDiff === null
              ? 'Set your renewal date below'
              : brakeDiff < 0
                ? `Overdue by ${Math.abs(brakeDiff)} days`
                : brakeDiff === 0
                  ? 'Due today'
                  : `${brakeDiff} days remaining`
          }
          tone={
            brakeDiff === null
              ? 'neutral'
              : brakeDiff < 0
                ? 'negative'
                : brakeDiff <= 30
                  ? 'warning'
                  : 'positive'
          }
        />
        <StatCard
          label="Work Entries"
          value={summary.count}
          subtext={showAllMonths ? 'All logged records' : 'In selected month'}
        />
        <StatCard
          label="Shops Used"
          value={summary.shopsCount}
          subtext={summary.recentShops[0] ? `Latest: ${summary.recentShops[0]}` : 'No shops logged yet'}
        />
      </div>

      {/* Break Options (Annual Break Date Configuration) */}
      <form
        onSubmit={handleSaveBreakDate}
        className="bg-white border border-[#e2e9e6] rounded-xl p-5 shadow-[0_1px_2px_rgba(13,38,33,0.03)] space-y-3"
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="h-8 w-8 rounded-lg bg-[#fef9e7] text-[#9f6d0d] flex items-center justify-center">
              <CalendarClock className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-[#0d2621]">Break Schedule Option</h2>
              <p className="text-xs text-[#60746d]">
                Set or renew the bus&apos;s annual break test / fitness date (alerts trigger within 30 days).
              </p>
            </div>
          </div>

          {brakeDiff !== null && (
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold self-start sm:self-auto ${
                brakeDiff < 0
                  ? 'bg-[#fef2f2] border border-[#fecaca] text-[#b91c1c]'
                  : brakeDiff <= 30
                    ? 'bg-[#fef9e7] border border-[#f5da88] text-[#9f6d0d]'
                    : 'bg-[#ecfdf5] border border-[#a7f3d0] text-[#047857]'
              }`}
            >
              {brakeDiff < 0
                ? `Overdue (${Math.abs(brakeDiff)}d)`
                : brakeDiff === 0
                  ? 'Due Today'
                  : `${brakeDiff}d left`}
            </span>
          )}
        </div>

        {breakOptMsg && <WarningBanner tone={breakOptMsg.tone}>{breakOptMsg.text}</WarningBanner>}

        <div className="flex flex-col sm:flex-row sm:items-end gap-3 pt-1">
          <div className="w-full sm:max-w-xs">
            <label htmlFor="break-page-date" className="block text-xs font-medium text-slate-700 mb-1">
              Annual Break Date
            </label>
            <input
              id="break-page-date"
              type="date"
              value={brakeDate}
              onChange={(e) => setBrakeDate(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0d2621] focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={savingBreakDate}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#cbd6d1] bg-[#f4f7f6] px-4 py-2 text-xs font-semibold text-[#0d2621] hover:bg-[#ebf1ee] disabled:opacity-50 cursor-pointer"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>{savingBreakDate ? 'Updating…' : 'Save Break Date'}</span>
          </button>
        </div>
      </form>

      {errorMsg && <WarningBanner tone="error">{errorMsg}</WarningBanner>}
      {toastMsg && <WarningBanner tone="success">{toastMsg}</WarningBanner>}

      {/* Break Expense Entry Form */}
      {showForm && (
        <form
          onSubmit={handleSaveExpense}
          className="bg-white border border-[#e2e9e6] rounded-xl p-5 shadow-xs space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#0d2621]">
              {editingId ? 'Edit Break Expense' : 'New Break Expense Entry'}
            </h2>
            <button
              type="button"
              onClick={() => {
                setShowForm(false)
                setEditingId(null)
              }}
              className="text-xs font-medium text-[#60746d] hover:text-[#0d2621] cursor-pointer"
            >
              Close
            </button>
          </div>

          {/* Quick-pick presets for Type of Work Done */}
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#60746d] mb-2">
              Quick Select Work Type
            </p>
            <div className="flex flex-wrap gap-1.5">
              {WORK_TYPE_PRESETS.map((preset) => {
                const active = workType.trim().toLowerCase() === preset.toLowerCase()
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setWorkType(preset)}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-medium border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#0d2621] border-[#0d2621] text-white'
                        : 'bg-[#f4f7f6] border-[#e2e9e6] text-[#29423a] hover:border-[#0d2621]'
                    }`}
                  >
                    {preset}
                  </button>
                )
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label htmlFor="break-work-type" className="block text-xs font-medium text-slate-700 mb-1">
                Type of Work Done *
              </label>
              <input
                id="break-work-type"
                type="text"
                required
                value={workType}
                onChange={(e) => setWorkType(e.target.value)}
                placeholder="e.g. Brake Lining & Body Patch"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0d2621] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="break-expense-amount" className="block text-xs font-medium text-slate-700 mb-1">
                Expense (₹) *
              </label>
              <input
                id="break-expense-amount"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-[#0d2621] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="break-shop-name" className="block text-xs font-medium text-slate-700 mb-1">
                Shop / Workshop *
              </label>
              <input
                id="break-shop-name"
                type="text"
                required
                value={shopName}
                onChange={(e) => setShopName(e.target.value)}
                placeholder="e.g. Sree Krishna Body Works"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0d2621] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="break-expense-date" className="block text-xs font-medium text-slate-700 mb-1">
                Work Date *
              </label>
              <input
                id="break-expense-date"
                type="date"
                required
                value={expenseDate}
                onChange={(e) => setExpenseDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0d2621] focus:outline-none"
              />
            </div>
          </div>

          {summary.recentShops.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#60746d]">
              <span>Recent shops:</span>
              {summary.recentShops.map((shop) => (
                <button
                  key={shop}
                  type="button"
                  onClick={() => setShopName(shop)}
                  className="inline-flex items-center gap-1 rounded-full bg-[#ebf1ee] px-2.5 py-0.5 text-[11px] font-medium text-[#0d2621] hover:bg-[#d5e0dc] cursor-pointer"
                >
                  <Store className="h-3 w-3" />
                  <span>{shop}</span>
                </button>
              ))}
            </div>
          )}

          <div>
            <label htmlFor="break-expense-notes" className="block text-xs font-medium text-slate-700 mb-1">
              Notes (optional)
            </label>
            <input
              id="break-expense-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Bill number, parts replaced, or extra details"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0d2621] focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setShowForm(false)
                setEditingId(null)
              }}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-[#0d2621] px-4 py-1.5 text-sm font-semibold text-white hover:bg-[#163830] disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Saving…' : editingId ? 'Update Expense' : 'Save Break Expense'}
            </button>
          </div>
        </form>
      )}

      {/* Filter Bar */}
      <div className="bg-white border border-[#e2e9e6] rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-bold text-[#0d2621]">Break Expense Log</h2>
        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex items-center gap-2 text-xs font-medium text-[#29423a] cursor-pointer">
            <input
              type="checkbox"
              checked={showAllMonths}
              onChange={(e) => setShowAllMonths(e.target.checked)}
              className="rounded border-slate-300 accent-[#0d2621]"
            />
            <span>All months</span>
          </label>
          {!showAllMonths && (
            <input
              type="month"
              value={monthFilter}
              aria-label="Filter break expenses by month"
              onChange={(e) => setMonthFilter(e.target.value)}
              className="rounded-lg border border-[#cbd6d1] bg-[#f4f7f6] px-2.5 py-1 text-xs font-medium text-[#0d2621] focus:outline-none"
            />
          )}
        </div>
      </div>

      {/* Expense List */}
      {loading ? (
        <div className="h-40 bg-white border border-[#e2e9e6] rounded-xl animate-pulse" />
      ) : expenses.length === 0 ? (
        <EmptyState
          icon={<Wrench className="h-6 w-6" />}
          title="No break expenses logged"
          description="Record any brake overhaul, body painting, fitness prep, or workshop charges along with the shop name."
          action={
            <button
              type="button"
              onClick={openAddForm}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0d2621] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#163830] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Break Expense</span>
            </button>
          }
        />
      ) : (
        <div className="bg-white border border-[#e2e9e6] rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(13,38,33,0.03)]">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-[#e2e9e6] bg-[#f4f7f6] text-[11px] font-semibold uppercase tracking-wider text-[#60746d]">
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Work Done</th>
                  <th className="py-3 px-4">Shop</th>
                  <th className="py-3 px-4 text-right">Expense</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ebf1ee]">
                {expenses.map((item) => (
                  <tr key={item.id} className="hover:bg-[#f4f7f6]/70 transition-colors">
                    <td className="py-3 px-4 whitespace-nowrap text-xs font-medium text-[#29423a]">
                      {formatDisplayDate(item.expense_date)}
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-[#0d2621]">{item.work_type}</p>
                      {item.notes && <p className="text-xs text-[#60746d] mt-0.5">{item.notes}</p>}
                    </td>
                    <td className="py-3 px-4">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-[#ebf1ee] px-2.5 py-0.5 text-xs font-medium text-[#0d2621]">
                        <Store className="h-3 w-3 text-[#0f766e]" />
                        {item.shop_name}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-bold tabular-nums text-[#0d2621]">
                      {formatINR(Number(item.amount) || 0)}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditForm(item)}
                          aria-label={`Edit ${item.work_type}`}
                          className="p-1.5 rounded-lg text-[#60746d] hover:text-[#0d2621] hover:bg-[#ebf1ee] cursor-pointer"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(item)}
                          aria-label={`Delete ${item.work_type}`}
                          className="p-1.5 rounded-lg text-[#60746d] hover:text-[#b91c1c] hover:bg-[#fef2f2] cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete break expense?"
        description={
          deleteTarget
            ? `Remove "${deleteTarget.work_type}" (${formatINR(Number(deleteTarget.amount))}) at ${deleteTarget.shop_name}?`
            : ''
        }
        confirmLabel="Delete"
        destructive
        busy={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  )
}
