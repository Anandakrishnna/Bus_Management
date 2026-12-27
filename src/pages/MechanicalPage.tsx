import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { useParams } from 'react-router-dom'
import { Hammer, Plus, Trash2, Wrench } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { logAppError } from '../lib/errorLogger'
import { supabase } from '../lib/supabase'
import type { MechanicalWork, NonMechanicalLabor } from '../types/database'
import {
  formatDisplayDate,
  formatINR,
  getCurrentMonthIST,
  getMonthDateBounds,
  getTodayIST,
} from '../lib/format'
import { computeMechanicalTotal } from '../lib/businessModules'
import { ConfirmModal, EmptyState, StatCard, WarningBanner } from '../components/ui'

type ActiveTab = 'mechanical' | 'labor'

export function MechanicalPage() {
  const { busId } = useParams<{ busId: string }>()
  const { buses } = useAuth()
  const bus = buses.find((b) => b.id === busId)
  const todayIST = getTodayIST()
  const currentMonthIST = getCurrentMonthIST()

  const [tab, setTab] = useState<ActiveTab>('mechanical')
  const [monthFilter, setMonthFilter] = useState<string>(currentMonthIST)
  const [showAllMonths, setShowAllMonths] = useState(false)

  const [works, setWorks] = useState<MechanicalWork[]>([])
  const [laborRows, setLaborRows] = useState<NonMechanicalLabor[]>([])
  const [loading, setLoading] = useState(true)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [toastMsg, setToastMsg] = useState<string | null>(null)

  // Mechanical form
  const [showMechForm, setShowMechForm] = useState(false)
  const [editingMechId, setEditingMechId] = useState<string | null>(null)
  const [mechDate, setMechDate] = useState(todayIST)
  const [partName, setPartName] = useState('')
  const [partCost, setPartCost] = useState('')
  const [laborCost, setLaborCost] = useState('')
  const [mechNotes, setMechNotes] = useState('')
  const [savingMech, setSavingMech] = useState(false)

  // Non-mechanical labor form
  const [showLaborForm, setShowLaborForm] = useState(false)
  const [editingLaborId, setEditingLaborId] = useState<string | null>(null)
  const [laborDate, setLaborDate] = useState(todayIST)
  const [laborDesc, setLaborDesc] = useState('')
  const [laborAmount, setLaborAmount] = useState('')
  const [laborNotes, setLaborNotes] = useState('')
  const [savingLabor, setSavingLabor] = useState(false)

  // Delete confirm
  const [deleteTarget, setDeleteTarget] = useState<{
    kind: ActiveTab
    id: string
    label: string
  } | null>(null)
  const [deleting, setDeleting] = useState(false)

  const loadLogs = useCallback(async () => {
    if (!busId) return
    setLoading(true)
    setErrorMsg(null)
    try {
      let mechQuery = supabase
        .from('mechanical_works')
        .select('*')
        .eq('bus_id', busId)
        .order('work_date', { ascending: false })

      let laborQuery = supabase
        .from('non_mechanical_labor')
        .select('*')
        .eq('bus_id', busId)
        .order('work_date', { ascending: false })

      if (!showAllMonths && monthFilter) {
        const { start, end } = getMonthDateBounds(monthFilter)
        mechQuery = mechQuery.gte('work_date', start).lte('work_date', end)
        laborQuery = laborQuery.gte('work_date', start).lte('work_date', end)
      }

      const [mechRes, laborRes] = await Promise.all([mechQuery, laborQuery])
      if (mechRes.error || laborRes.error) {
        setErrorMsg(mechRes.error?.message || laborRes.error?.message || 'Failed to load logs.')
        return
      }
      setWorks((mechRes.data ?? []) as MechanicalWork[])
      setLaborRows((laborRes.data ?? []) as NonMechanicalLabor[])
    } finally {
      setLoading(false)
    }
  }, [busId, monthFilter, showAllMonths])

  useEffect(() => {
    void loadLogs()
  }, [loadLogs])

  const totals = useMemo(() => {
    const mechTotal = works.reduce(
      (sum, w) => sum + computeMechanicalTotal(Number(w.part_cost), Number(w.labor_cost)),
      0
    )
    const nonMechTotal = laborRows.reduce((sum, l) => sum + (Number(l.cost) || 0), 0)
    return {
      mechTotal,
      nonMechTotal,
      combined: mechTotal + nonMechTotal,
      entries: works.length + laborRows.length,
    }
  }, [works, laborRows])

  const liveMechFormTotal = computeMechanicalTotal(
    Number.parseFloat(partCost) || 0,
    Number.parseFloat(laborCost) || 0
  )

  const openAddMech = () => {
    setEditingMechId(null)
    setMechDate(todayIST)
    setPartName('')
    setPartCost('')
    setLaborCost('')
    setMechNotes('')
    setShowMechForm(true)
    setErrorMsg(null)
  }

  const openEditMech = (w: MechanicalWork) => {
    setEditingMechId(w.id)
    setMechDate(w.work_date)
    setPartName(w.part_name)
    setPartCost(String(w.part_cost))
    setLaborCost(String(w.labor_cost))
    setMechNotes(w.notes ?? '')
    setShowMechForm(true)
    setErrorMsg(null)
  }

  const handleSaveMech = async (e: FormEvent) => {
    e.preventDefault()
    if (!busId || !partName.trim()) return
    setErrorMsg(null)
    setToastMsg(null)
    setSavingMech(true)

    const payload = {
      bus_id: busId,
      work_date: mechDate,
      part_name: partName.trim(),
      part_cost: Number.parseFloat(partCost) || 0,
      labor_cost: Number.parseFloat(laborCost) || 0,
      notes: mechNotes.trim() || null,
    }

    try {
      if (editingMechId) {
        const { error } = await supabase
          .from('mechanical_works')
          .update(payload)
          .eq('id', editingMechId)
        if (error) {
          setErrorMsg(error.message)
          void logAppError({
            module: 'Mechanical Work',
            errorMessage: error.message,
            submittedInput: payload,
          })
          return
        }
        setToastMsg('Mechanical work record updated.')
      } else {
        const { error } = await supabase.from('mechanical_works').insert(payload)
        if (error) {
          setErrorMsg(error.message)
          void logAppError({
            module: 'Mechanical Work',
            errorMessage: error.message,
            submittedInput: payload,
          })
          return
        }
        setToastMsg('Mechanical work record added.')
      }
      setShowMechForm(false)
      setEditingMechId(null)
      await loadLogs()
    } finally {
      setSavingMech(false)
    }
  }

  const openAddLabor = () => {
    setEditingLaborId(null)
    setLaborDate(todayIST)
    setLaborDesc('')
    setLaborAmount('')
    setLaborNotes('')
    setShowLaborForm(true)
    setErrorMsg(null)
  }

  const openEditLabor = (l: NonMechanicalLabor) => {
    setEditingLaborId(l.id)
    setLaborDate(l.work_date)
    setLaborDesc(l.description)
    setLaborAmount(String(l.cost))
    setLaborNotes(l.notes ?? '')
    setShowLaborForm(true)
    setErrorMsg(null)
  }

  const handleSaveLabor = async (e: FormEvent) => {
    e.preventDefault()
    if (!busId || !laborDesc.trim()) return
    setErrorMsg(null)
    setToastMsg(null)
    setSavingLabor(true)

    const payload = {
      bus_id: busId,
      work_date: laborDate,
      description: laborDesc.trim(),
      cost: Number.parseFloat(laborAmount) || 0,
      notes: laborNotes.trim() || null,
    }

    try {
      if (editingLaborId) {
        const { error } = await supabase
          .from('non_mechanical_labor')
          .update(payload)
          .eq('id', editingLaborId)
        if (error) {
          setErrorMsg(error.message)
          return
        }
        setToastMsg('Labor record updated.')
      } else {
        const { error } = await supabase.from('non_mechanical_labor').insert(payload)
        if (error) {
          setErrorMsg(error.message)
          return
        }
        setToastMsg('Non-mechanical labor record added.')
      }
      setShowLaborForm(false)
      setEditingLaborId(null)
      await loadLogs()
    } finally {
      setSavingLabor(false)
    }
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      const table =
        deleteTarget.kind === 'mechanical' ? 'mechanical_works' : 'non_mechanical_labor'
      const { error } = await supabase.from(table).delete().eq('id', deleteTarget.id)
      if (error) {
        setErrorMsg(error.message)
      } else {
        setDeleteTarget(null)
        setToastMsg('Record deleted.')
        await loadLogs()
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
              Mechanical & Labor
            </h1>
            {bus && (
              <span className="text-xs font-medium px-2 py-0.5 rounded bg-slate-200 text-slate-800">
                {bus.registration_number}
              </span>
            )}
          </div>
          <p className="text-sm text-slate-500 mt-0.5">
            Track part replacements, repair labor, and non-mechanical labor costs.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 bg-white border border-slate-300 rounded-md px-2.5 py-2 cursor-pointer">
            <input
              type="checkbox"
              checked={showAllMonths}
              onChange={(e) => setShowAllMonths(e.target.checked)}
              className="rounded border-slate-300"
            />
            <span>All months</span>
          </label>
          {!showAllMonths && (
            <input
              type="month"
              value={monthFilter}
              onChange={(e) => setMonthFilter(e.target.value || currentMonthIST)}
              aria-label="Filter logs by month"
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm focus:border-slate-900 focus:outline-none"
            />
          )}
          <button
            type="button"
            onClick={tab === 'mechanical' ? openAddMech : openAddLabor}
            className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>{tab === 'mechanical' ? 'Add Mechanical Work' : 'Add Labor Cost'}</span>
          </button>
        </div>
      </div>

      {toastMsg && <WarningBanner tone="success">{toastMsg}</WarningBanner>}
      {errorMsg && <WarningBanner tone="error">{errorMsg}</WarningBanner>}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <StatCard label="Mechanical Work" value={formatINR(totals.mechTotal)} />
        <StatCard label="Non-Mechanical Labor" value={formatINR(totals.nonMechTotal)} />
        <StatCard label="Combined Cost" value={formatINR(totals.combined)} />
        <StatCard label="Entries" value={totals.entries} />
      </div>

      {/* Tabs */}
      <div className="border-b border-slate-200 flex gap-6">
        <button
          type="button"
          onClick={() => setTab('mechanical')}
          className={`pb-2.5 text-sm font-medium border-b-2 transition-colors cursor-pointer ${
            tab === 'mechanical'
              ? 'border-slate-900 text-slate-900'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          Mechanical Work ({works.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('labor')}
          className={`pb-2.5 text-sm font-medium border-b-2 transition-colors cursor-pointer ${
            tab === 'labor'
              ? 'border-slate-900 text-slate-900'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          Non-Mechanical Labor ({laborRows.length})
        </button>
      </div>

      {tab === 'mechanical' && (
        <div className="space-y-4">
          {showMechForm && (
            <form
              onSubmit={handleSaveMech}
              className="bg-white border border-slate-300 rounded-lg p-5 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900">
                  {editingMechId ? 'Edit Mechanical Work' : 'Log Mechanical Work'}
                </h2>
                <span className="text-xs font-semibold text-slate-900 tabular-nums">
                  Total: {formatINR(liveMechFormTotal)}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label htmlFor="mech-date" className="block text-xs font-medium text-slate-700 mb-1">
                    Date *
                  </label>
                  <input
                    id="mech-date"
                    type="date"
                    required
                    value={mechDate}
                    onChange={(e) => setMechDate(e.target.value)}
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="mech-part" className="block text-xs font-medium text-slate-700 mb-1">
                    Part Name *
                  </label>
                  <input
                    id="mech-part"
                    type="text"
                    required
                    value={partName}
                    onChange={(e) => setPartName(e.target.value)}
                    placeholder="e.g. Clutch plate"
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="mech-part-cost" className="block text-xs font-medium text-slate-700 mb-1">
                    Part Cost (₹)
                  </label>
                  <input
                    id="mech-part-cost"
                    type="number"
                    min="0"
                    step="0.01"
                    inputMode="decimal"
                    value={partCost}
                    onChange={(e) => setPartCost(e.target.value)}
                    onWheel={(e) => e.currentTarget.blur()}
                    placeholder="0"
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-right text-sm tabular-nums focus:border-slate-900 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="mech-labor-cost" className="block text-xs font-medium text-slate-700 mb-1">
                    Labor Cost (₹)
                  </label>
                  <input
                    id="mech-labor-cost"
                    type="number"
                    min="0"
                    step="0.01"
                    inputMode="decimal"
                    value={laborCost}
                    onChange={(e) => setLaborCost(e.target.value)}
                    onWheel={(e) => e.currentTarget.blur()}
                    placeholder="0"
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-right text-sm tabular-nums focus:border-slate-900 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="mech-notes" className="block text-xs font-medium text-slate-700 mb-1">
                  Notes (optional)
                </label>
                <input
                  id="mech-notes"
                  type="text"
                  value={mechNotes}
                  onChange={(e) => setMechNotes(e.target.value)}
                  placeholder="Workshop name or details"
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowMechForm(false)}
                  className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingMech}
                  className="rounded-md bg-slate-900 px-4 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                >
                  {savingMech ? 'Saving…' : 'Save Mechanical Record'}
                </button>
              </div>
            </form>
          )}

          {loading ? (
            <div className="h-24 rounded-lg bg-white border border-slate-200 animate-pulse" />
          ) : works.length === 0 ? (
            <EmptyState
              icon={<Wrench className="h-8 w-8" />}
              title="No mechanical work logged"
              description="Record part replacements and repair labor for this bus."
              action={
                <button
                  type="button"
                  onClick={openAddMech}
                  className="rounded-md bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 cursor-pointer"
                >
                  Add Mechanical Work
                </button>
              }
            />
          ) : (
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      <th className="py-3 px-4">Date</th>
                      <th className="py-3 px-4">Part</th>
                      <th className="py-3 px-4 text-right">Part Cost</th>
                      <th className="py-3 px-4 text-right">Labor Cost</th>
                      <th className="py-3 px-4 text-right">Total</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {works.map((w) => {
                      const total = computeMechanicalTotal(
                        Number(w.part_cost),
                        Number(w.labor_cost)
                      )
                      return (
                        <tr key={w.id} className="hover:bg-slate-50">
                          <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                            {formatDisplayDate(w.work_date)}
                          </td>
                          <td className="py-3 px-4">
                            <p className="font-medium text-slate-900">{w.part_name}</p>
                            {w.notes && <p className="text-xs text-slate-500">{w.notes}</p>}
                          </td>
                          <td className="py-3 px-4 text-right tabular-nums text-slate-700">
                            {formatINR(Number(w.part_cost))}
                          </td>
                          <td className="py-3 px-4 text-right tabular-nums text-slate-700">
                            {formatINR(Number(w.labor_cost))}
                          </td>
                          <td className="py-3 px-4 text-right tabular-nums font-semibold text-slate-900">
                            {formatINR(total)}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-3">
                              <button
                                type="button"
                                onClick={() => openEditMech(w)}
                                className="text-xs font-medium text-slate-700 hover:text-slate-900 underline cursor-pointer"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setDeleteTarget({
                                    kind: 'mechanical',
                                    id: w.id,
                                    label: w.part_name,
                                  })
                                }
                                aria-label={`Delete ${w.part_name}`}
                                className="text-slate-400 hover:text-red-600 cursor-pointer"
                              >
                                <Trash2 className="h-4 w-4" />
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
      )}

      {tab === 'labor' && (
        <div className="space-y-4">
          {showLaborForm && (
            <form
              onSubmit={handleSaveLabor}
              className="bg-white border border-slate-300 rounded-lg p-5 space-y-4"
            >
              <h2 className="text-sm font-semibold text-slate-900">
                {editingLaborId ? 'Edit Non-Mechanical Labor' : 'Log Non-Mechanical Labor'}
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="labor-date" className="block text-xs font-medium text-slate-700 mb-1">
                    Date *
                  </label>
                  <input
                    id="labor-date"
                    type="date"
                    required
                    value={laborDate}
                    onChange={(e) => setLaborDate(e.target.value)}
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="labor-desc" className="block text-xs font-medium text-slate-700 mb-1">
                    Description *
                  </label>
                  <input
                    id="labor-desc"
                    type="text"
                    required
                    value={laborDesc}
                    onChange={(e) => setLaborDesc(e.target.value)}
                    placeholder="e.g. Body painting / upholstery"
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="labor-cost" className="block text-xs font-medium text-slate-700 mb-1">
                    Cost (₹) *
                  </label>
                  <input
                    id="labor-cost"
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    inputMode="decimal"
                    value={laborAmount}
                    onChange={(e) => setLaborAmount(e.target.value)}
                    onWheel={(e) => e.currentTarget.blur()}
                    placeholder="0"
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-right text-sm tabular-nums focus:border-slate-900 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="labor-notes" className="block text-xs font-medium text-slate-700 mb-1">
                  Notes (optional)
                </label>
                <input
                  id="labor-notes"
                  type="text"
                  value={laborNotes}
                  onChange={(e) => setLaborNotes(e.target.value)}
                  placeholder="Optional remarks"
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowLaborForm(false)}
                  className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingLabor}
                  className="rounded-md bg-slate-900 px-4 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                >
                  {savingLabor ? 'Saving…' : 'Save Labor Record'}
                </button>
              </div>
            </form>
          )}

          {loading ? (
            <div className="h-24 rounded-lg bg-white border border-slate-200 animate-pulse" />
          ) : laborRows.length === 0 ? (
            <EmptyState
              icon={<Hammer className="h-8 w-8" />}
              title="No non-mechanical labor logged"
              description="Log body work, painting, electrical, or general labor costs not tied to a part."
              action={
                <button
                  type="button"
                  onClick={openAddLabor}
                  className="rounded-md bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 cursor-pointer"
                >
                  Add Labor Cost
                </button>
              }
            />
          ) : (
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      <th className="py-3 px-4">Date</th>
                      <th className="py-3 px-4">Description</th>
                      <th className="py-3 px-4 text-right">Cost</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {laborRows.map((l) => (
                      <tr key={l.id} className="hover:bg-slate-50">
                        <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                          {formatDisplayDate(l.work_date)}
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-medium text-slate-900">{l.description}</p>
                          {l.notes && <p className="text-xs text-slate-500">{l.notes}</p>}
                        </td>
                        <td className="py-3 px-4 text-right tabular-nums font-semibold text-slate-900">
                          {formatINR(Number(l.cost))}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-3">
                            <button
                              type="button"
                              onClick={() => openEditLabor(l)}
                              className="text-xs font-medium text-slate-700 hover:text-slate-900 underline cursor-pointer"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setDeleteTarget({
                                  kind: 'labor',
                                  id: l.id,
                                  label: l.description,
                                })
                              }
                              aria-label={`Delete ${l.description}`}
                              className="text-slate-400 hover:text-red-600 cursor-pointer"
                            >
                              <Trash2 className="h-4 w-4" />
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
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete record?"
        description={`Remove "${deleteTarget?.label ?? ''}" permanently?`}
        confirmLabel="Delete"
        destructive
        busy={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  )
}
