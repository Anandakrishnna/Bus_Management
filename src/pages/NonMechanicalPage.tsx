import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { useParams } from 'react-router-dom'
import { Music, Pencil, Plus, Trash2 } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { logAppError } from '../lib/errorLogger'
import { supabase } from '../lib/supabase'
import { useRealtimeRefresh } from '../lib/useRealtimeRefresh'
import type { NonMechanicalLabor } from '../types/database'
import {
  formatDisplayDate,
  formatINR,
  getCurrentMonthIST,
  getMonthDateBounds,
  getTodayIST,
} from '../lib/format'
import { ConfirmModal, EmptyState, StatCard, WarningBanner } from '../components/ui'

const NON_MECH_PRESETS = [
  'Music Set & Speakers',
  'LED & Fancy Lights',
  'Seat Covers & Curtains',
  'Stickering & Name Board',
  'CCTV / GPS System',
  'Interior Wash & Polish',
  'Horn / Mirror / Accessories',
  'General Non-Mech Labor',
]

export function NonMechanicalPage() {
  const { busId } = useParams<{ busId: string }>()
  const { buses } = useAuth()
  const bus = buses.find((b) => b.id === busId)
  const todayIST = getTodayIST()
  const currentMonthIST = getCurrentMonthIST()

  const [monthFilter, setMonthFilter] = useState(currentMonthIST)
  const [showAllMonths, setShowAllMonths] = useState(false)
  const [rows, setRows] = useState<NonMechanicalLabor[]>([])
  const [loading, setLoading] = useState(true)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [toastMsg, setToastMsg] = useState<string | null>(null)

  // Form state
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [workDate, setWorkDate] = useState(todayIST)
  const [description, setDescription] = useState('')
  const [cost, setCost] = useState('')
  const [notes, setNotes] = useState('')
  const [saving, setSaving] = useState(false)

  // Delete confirmation
  const [deleteTarget, setDeleteTarget] = useState<NonMechanicalLabor | null>(null)
  const [deleting, setDeleting] = useState(false)

  const loadExpenses = useCallback(async () => {
    if (!busId) return
    setLoading(true)
    setErrorMsg(null)
    try {
      let query = supabase
        .from('non_mechanical_labor')
        .select('*')
        .eq('bus_id', busId)
        .order('work_date', { ascending: false })
        .order('created_at', { ascending: false })

      if (!showAllMonths && monthFilter) {
        const { start, end } = getMonthDateBounds(monthFilter)
        query = query.gte('work_date', start).lte('work_date', end)
      }

      const { data, error } = await query
      if (error) {
        setErrorMsg(error.message)
        return
      }
      setRows((data ?? []) as NonMechanicalLabor[])
    } finally {
      setLoading(false)
    }
  }, [busId, monthFilter, showAllMonths])

  useEffect(() => {
    void loadExpenses()
  }, [loadExpenses])

  useRealtimeRefresh(`non-mech-${busId ?? 'none'}`, Boolean(busId), loadExpenses)

  const summary = useMemo(() => {
    const total = Math.round(rows.reduce((sum, r) => sum + (Number(r.cost) || 0), 0) * 100) / 100
    const highest = rows.reduce((max, r) => Math.max(max, Number(r.cost) || 0), 0)
    const latest = rows[0] ?? null
    return {
      total,
      count: rows.length,
      highest,
      latest,
    }
  }, [rows])

  const openAddForm = () => {
    setEditingId(null)
    setWorkDate(todayIST)
    setDescription('')
    setCost('')
    setNotes('')
    setShowForm(true)
    setErrorMsg(null)
    setToastMsg(null)
  }

  const openEditForm = (row: NonMechanicalLabor) => {
    setEditingId(row.id)
    setWorkDate(row.work_date)
    setDescription(row.description)
    setCost(String(row.cost))
    setNotes(row.notes ?? '')
    setShowForm(true)
    setErrorMsg(null)
    setToastMsg(null)
  }

  const handleSave = async (e: FormEvent) => {
    e.preventDefault()
    if (!busId) return
    setErrorMsg(null)
    setToastMsg(null)

    const trimmedDesc = description.trim()
    const parsedCost = Number.parseFloat(cost)
    if (!trimmedDesc) {
      setErrorMsg('Please enter what the non-mechanical expense was for.')
      return
    }
    if (!Number.isFinite(parsedCost) || parsedCost < 0) {
      setErrorMsg('Enter a valid expense amount (0 or higher).')
      return
    }

    setSaving(true)
    const payload = {
      bus_id: busId,
      work_date: workDate,
      description: trimmedDesc,
      cost: Math.round(parsedCost * 100) / 100,
      notes: notes.trim() || null,
    }

    try {
      if (editingId) {
        const { error } = await supabase
          .from('non_mechanical_labor')
          .update(payload)
          .eq('id', editingId)
        if (error) {
          setErrorMsg(error.message)
          void logAppError({
            module: 'Non-Mechanical Expense',
            errorMessage: error.message,
            submittedInput: payload,
          })
          return
        }
        setToastMsg('Non-mechanical expense updated.')
      } else {
        const { error } = await supabase.from('non_mechanical_labor').insert(payload)
        if (error) {
          setErrorMsg(error.message)
          void logAppError({
            module: 'Non-Mechanical Expense',
            errorMessage: error.message,
            submittedInput: payload,
          })
          return
        }
        setToastMsg('Non-mechanical expense added.')
      }
      setShowForm(false)
      setEditingId(null)
      await loadExpenses()
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      const { error } = await supabase
        .from('non_mechanical_labor')
        .delete()
        .eq('id', deleteTarget.id)
      if (error) {
        setErrorMsg(error.message)
        return
      }
      setDeleteTarget(null)
      setToastMsg('Non-mechanical expense deleted.')
      await loadExpenses()
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <p className="eyebrow mb-0.5">{bus?.registration_number ?? 'Bus'} · Accessories &amp; Upkeep</p>
          <h1 className="text-2xl sm:text-[26px] font-bold text-[#0d2621] tracking-tight">
            Non-Mechanical Expenses
          </h1>
          <p className="text-xs text-[#60746d] mt-0.5">
            Track music sets, lighting, seat covers, stickers, CCTV/GPS, accessories, and general upkeep.
          </p>
        </div>

        <button
          type="button"
          onClick={openAddForm}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#0d2621] px-4 py-2 text-xs font-semibold text-white hover:bg-[#163830] shadow-xs transition-colors cursor-pointer self-start sm:self-auto"
        >
          <Plus className="h-4 w-4" />
          <span>Add Non-Mechanical Expense</span>
        </button>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label={showAllMonths ? 'Total Non-Mechanical' : `Non-Mechanical (${monthFilter})`}
          value={formatINR(summary.total)}
          subtext={`${summary.count} ${summary.count === 1 ? 'entry' : 'entries'}`}
          tone={summary.total > 0 ? 'warning' : 'neutral'}
        />
        <StatCard
          label="Entries Logged"
          value={summary.count}
          subtext={showAllMonths ? 'All months' : 'Selected month'}
        />
        <StatCard
          label="Highest Single Item"
          value={formatINR(summary.highest)}
          subtext={summary.highest > 0 ? 'Peak item in period' : 'No items yet'}
        />
        <StatCard
          label="Latest Item"
          value={summary.latest ? formatINR(Number(summary.latest.cost) || 0) : formatINR(0)}
          subtext={summary.latest ? summary.latest.description : 'Nothing logged yet'}
        />
      </div>

      {errorMsg && <WarningBanner tone="error">{errorMsg}</WarningBanner>}
      {toastMsg && <WarningBanner tone="success">{toastMsg}</WarningBanner>}

      {/* Entry Form */}
      {showForm && (
        <form
          onSubmit={handleSave}
          className="bg-white border border-[#e2e9e6] rounded-xl p-5 shadow-xs space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#0d2621]">
              {editingId ? 'Edit Non-Mechanical Expense' : 'New Non-Mechanical Expense'}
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

          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#60746d] mb-2">
              Quick Select Item
            </p>
            <div className="flex flex-wrap gap-1.5">
              {NON_MECH_PRESETS.map((preset) => {
                const active = description.trim().toLowerCase() === preset.toLowerCase()
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setDescription(preset)}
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

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="non-mech-desc" className="block text-xs font-medium text-slate-700 mb-1">
                Expense Item / Description *
              </label>
              <input
                id="non-mech-desc"
                type="text"
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="e.g. Music Set & Amplifier"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0d2621] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="non-mech-cost" className="block text-xs font-medium text-slate-700 mb-1">
                Expense Amount (₹) *
              </label>
              <input
                id="non-mech-cost"
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                required
                value={cost}
                onChange={(e) => setCost(e.target.value)}
                placeholder="0.00"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-[#0d2621] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="non-mech-date" className="block text-xs font-medium text-slate-700 mb-1">
                Date *
              </label>
              <input
                id="non-mech-date"
                type="date"
                required
                value={workDate}
                onChange={(e) => setWorkDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#0d2621] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="non-mech-notes" className="block text-xs font-medium text-slate-700 mb-1">
              Notes / Shop Name (optional)
            </label>
            <input
              id="non-mech-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Audio Hub Thrissur, Pioneer 4-speaker setup"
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
              {saving ? 'Saving…' : editingId ? 'Update Expense' : 'Save Expense'}
            </button>
          </div>
        </form>
      )}

      {/* Filter Bar */}
      <div className="bg-white border border-[#e2e9e6] rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-bold text-[#0d2621]">Non-Mechanical Expense Log</h2>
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
              aria-label="Filter non-mechanical expenses by month"
              onChange={(e) => setMonthFilter(e.target.value || currentMonthIST)}
              className="rounded-lg border border-[#cbd6d1] bg-[#f4f7f6] px-2.5 py-1 text-xs font-medium text-[#0d2621] focus:outline-none"
            />
          )}
        </div>
      </div>

      {/* Log Table */}
      {loading ? (
        <div className="h-40 bg-white border border-[#e2e9e6] rounded-xl animate-pulse" />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={<Music className="h-6 w-6" />}
          title="No non-mechanical expenses logged"
          description="Log items like music set, fancy lights, seat covers, stickers, CCTV, or general upkeep for this bus."
          action={
            <button
              type="button"
              onClick={openAddForm}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0d2621] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#163830] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Non-Mechanical Expense</span>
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
                  <th className="py-3 px-4">Expense Item</th>
                  <th className="py-3 px-4">Notes / Shop</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ebf1ee]">
                {rows.map((item) => (
                  <tr key={item.id} className="hover:bg-[#f4f7f6]/70 transition-colors">
                    <td className="py-3 px-4 whitespace-nowrap text-xs font-medium text-[#29423a]">
                      {formatDisplayDate(item.work_date)}
                    </td>
                    <td className="py-3 px-4 font-semibold text-[#0d2621]">
                      {item.description}
                    </td>
                    <td className="py-3 px-4 text-xs text-[#60746d]">
                      {item.notes || '—'}
                    </td>
                    <td className="py-3 px-4 text-right font-bold tabular-nums text-[#0d2621]">
                      {formatINR(Number(item.cost) || 0)}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditForm(item)}
                          aria-label={`Edit ${item.description}`}
                          className="p-1.5 rounded-lg text-[#60746d] hover:text-[#0d2621] hover:bg-[#ebf1ee] cursor-pointer"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(item)}
                          aria-label={`Delete ${item.description}`}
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
        title="Delete non-mechanical expense?"
        description={
          deleteTarget
            ? `Remove "${deleteTarget.description}" (${formatINR(Number(deleteTarget.cost))})?`
            : ''
        }
        confirmLabel="Delete"
        destructive
        busy={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  )
}
