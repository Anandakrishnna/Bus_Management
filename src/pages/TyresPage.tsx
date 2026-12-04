import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { useParams } from 'react-router-dom'
import { ChevronDown, ChevronRight, Disc, History, Plus, RotateCw, Trash2 } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { supabase } from '../lib/supabase'
import type { BusTyre, BusTyreCase } from '../types/database'
import { formatDisplayDate, getTodayIST } from '../lib/format'
import { ConfirmModal, EmptyState, StatCard, WarningBanner } from '../components/ui'

export function TyresPage() {
  const { busId } = useParams<{ busId: string }>()
  const { buses } = useAuth()
  const bus = buses.find((b) => b.id === busId)
  const todayIST = getTodayIST()

  const [tyres, setTyres] = useState<BusTyre[]>([])
  const [casesByTyre, setCasesByTyre] = useState<Record<string, BusTyreCase[]>>({})
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({})
  const [loading, setLoading] = useState(true)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [toastMsg, setToastMsg] = useState<string | null>(null)

  // Add/Edit tyre form
  const [showTyreForm, setShowTyreForm] = useState(false)
  const [editingTyreId, setEditingTyreId] = useState<string | null>(null)
  const [positionLabel, setPositionLabel] = useState('')
  const [purchaseDate, setPurchaseDate] = useState('')
  const [serialNumber, setSerialNumber] = useState('')
  const [initialCaseNumber, setInitialCaseNumber] = useState('1')
  const [notes, setNotes] = useState('')
  const [savingTyre, setSavingTyre] = useState(false)

  // Log Retread / New Case modal/form
  const [retreadTarget, setRetreadTarget] = useState<BusTyre | null>(null)
  const [caseEventDate, setCaseEventDate] = useState(todayIST)
  const [caseSerial, setCaseSerial] = useState('')
  const [caseNotes, setCaseNotes] = useState('')
  const [savingCase, setSavingCase] = useState(false)

  // Delete confirmation
  const [tyreToDelete, setTyreToDelete] = useState<BusTyre | null>(null)
  const [deleting, setDeleting] = useState(false)

  const loadTyres = useCallback(async () => {
    if (!busId) return
    setLoading(true)
    setErrorMsg(null)
    try {
      const [tyresRes, casesRes] = await Promise.all([
        supabase
          .from('bus_tyres')
          .select('*')
          .eq('bus_id', busId)
          .order('position_label', { ascending: true }),
        supabase
          .from('bus_tyre_cases')
          .select('*')
          .eq('bus_id', busId)
          .order('case_number', { ascending: false }),
      ])

      if (tyresRes.error || casesRes.error) {
        setErrorMsg(tyresRes.error?.message || casesRes.error?.message || 'Failed to load tyres.')
        return
      }

      const grouped: Record<string, BusTyreCase[]> = {}
      for (const c of (casesRes.data ?? []) as BusTyreCase[]) {
        if (!grouped[c.tyre_id]) grouped[c.tyre_id] = []
        grouped[c.tyre_id].push(c)
      }

      setTyres((tyresRes.data ?? []) as BusTyre[])
      setCasesByTyre(grouped)
    } finally {
      setLoading(false)
    }
  }, [busId])

  useEffect(() => {
    void loadTyres()
  }, [loadTyres])

  const stats = useMemo(() => {
    const totalTyres = tyres.length
    const brandNew = tyres.filter((t) => t.case_number === 1).length
    const retreaded = tyres.filter((t) => t.case_number > 1).length
    const totalCases = tyres.reduce((sum, t) => sum + t.case_number, 0)
    return { totalTyres, brandNew, retreaded, totalCases }
  }, [tyres])

  const openAddTyre = () => {
    setEditingTyreId(null)
    setPositionLabel('')
    setPurchaseDate('')
    setSerialNumber('')
    setInitialCaseNumber('1')
    setNotes('')
    setShowTyreForm(true)
    setRetreadTarget(null)
    setErrorMsg(null)
  }

  const openEditTyre = (tyre: BusTyre) => {
    setEditingTyreId(tyre.id)
    setPositionLabel(tyre.position_label)
    setPurchaseDate(tyre.purchase_date ?? '')
    setSerialNumber(tyre.serial_number ?? '')
    setInitialCaseNumber(String(tyre.case_number))
    setNotes(tyre.notes ?? '')
    setShowTyreForm(true)
    setRetreadTarget(null)
    setErrorMsg(null)
  }

  const handleSaveTyre = async (e: FormEvent) => {
    e.preventDefault()
    if (!busId || !positionLabel.trim()) return
    setErrorMsg(null)
    setToastMsg(null)
    setSavingTyre(true)

    try {
      if (editingTyreId) {
        const { error } = await supabase
          .from('bus_tyres')
          .update({
            position_label: positionLabel.trim(),
            purchase_date: purchaseDate || null,
            serial_number: serialNumber.trim() || null,
            notes: notes.trim() || null,
          })
          .eq('id', editingTyreId)

        if (error) {
          setErrorMsg(error.message)
          return
        }
        setToastMsg(`Updated tyre ${positionLabel.trim()}.`)
      } else {
        const parsedCase = Math.max(1, Number.parseInt(initialCaseNumber, 10) || 1)
        const { data: inserted, error } = await supabase
          .from('bus_tyres')
          .insert({
            bus_id: busId,
            position_label: positionLabel.trim(),
            purchase_date: purchaseDate || null,
            serial_number: serialNumber.trim() || null,
            case_number: parsedCase,
            notes: notes.trim() || null,
          })
          .select('*')
          .single()

        if (error || !inserted) {
          setErrorMsg(error?.message ?? 'Failed to add tyre.')
          return
        }

        const { error: caseErr } = await supabase.from('bus_tyre_cases').insert({
          tyre_id: inserted.id,
          bus_id: busId,
          case_number: parsedCase,
          event_date: purchaseDate || todayIST,
          serial_number: serialNumber.trim() || null,
          notes: notes.trim() || 'Initial tyre entry',
        })
        if (caseErr) {
          setErrorMsg(caseErr.message)
          return
        }
        setToastMsg(`Added tyre ${positionLabel.trim()} (Case ${parsedCase}).`)
      }

      setShowTyreForm(false)
      setEditingTyreId(null)
      await loadTyres()
    } finally {
      setSavingTyre(false)
    }
  }

  const openRetreadModal = (tyre: BusTyre) => {
    setRetreadTarget(tyre)
    setCaseEventDate(todayIST)
    setCaseSerial(tyre.serial_number ?? '')
    setCaseNotes('')
    setShowTyreForm(false)
    setErrorMsg(null)
  }

  const handleLogNewCase = async (e: FormEvent) => {
    e.preventDefault()
    if (!busId || !retreadTarget) return
    setErrorMsg(null)
    setToastMsg(null)
    setSavingCase(true)

    const nextCase = retreadTarget.case_number + 1
    try {
      // Ensure prior case exists in bus_tyre_cases if tyre was created outside this UI
      const existingCases = casesByTyre[retreadTarget.id] ?? []
      if (existingCases.length === 0) {
        const { error: seedErr } = await supabase.from('bus_tyre_cases').insert({
          tyre_id: retreadTarget.id,
          bus_id: busId,
          case_number: retreadTarget.case_number,
          event_date: retreadTarget.purchase_date || todayIST,
          serial_number: retreadTarget.serial_number,
          notes: retreadTarget.notes || 'Prior case record',
        })
        if (seedErr) {
          setErrorMsg(seedErr.message)
          return
        }
      }

      const { error: insertErr } = await supabase.from('bus_tyre_cases').insert({
        tyre_id: retreadTarget.id,
        bus_id: busId,
        case_number: nextCase,
        event_date: caseEventDate || todayIST,
        serial_number: caseSerial.trim() || null,
        notes: caseNotes.trim() || null,
      })

      if (insertErr) {
        setErrorMsg(insertErr.message)
        return
      }

      const { error: updErr } = await supabase
        .from('bus_tyres')
        .update({
          case_number: nextCase,
          serial_number: caseSerial.trim() || retreadTarget.serial_number,
          notes: caseNotes.trim() || retreadTarget.notes,
        })
        .eq('id', retreadTarget.id)

      if (updErr) {
        setErrorMsg(updErr.message)
        return
      }

      setExpandedIds((prev) => ({ ...prev, [retreadTarget.id]: true }))
      setToastMsg(`Logged Case ${nextCase} for ${retreadTarget.position_label}.`)
      setRetreadTarget(null)
      await loadTyres()
    } finally {
      setSavingCase(false)
    }
  }

  const handleDeleteTyre = async () => {
    if (!tyreToDelete) return
    setDeleting(true)
    try {
      const { error } = await supabase
        .from('bus_tyres')
        .delete()
        .eq('id', tyreToDelete.id)
      if (error) {
        setErrorMsg(error.message)
      } else {
        setTyreToDelete(null)
        setToastMsg('Tyre record deleted.')
        await loadTyres()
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
            <h1 className="text-xl font-semibold text-slate-900 tracking-tight">Tyre Assets</h1>
            {bus && (
              <span className="text-xs font-medium px-2 py-0.5 rounded bg-slate-200 text-slate-800">
                {bus.registration_number}
              </span>
            )}
          </div>
          <p className="text-sm text-slate-500 mt-0.5">
            Track each physical tyre by position and preserve full retread/case history.
          </p>
        </div>

        <button
          type="button"
          onClick={openAddTyre}
          className="inline-flex items-center justify-center gap-1.5 rounded-md bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          <span>Add Tyre</span>
        </button>
      </div>

      {toastMsg && <WarningBanner tone="success">{toastMsg}</WarningBanner>}
      {errorMsg && <WarningBanner tone="error">{errorMsg}</WarningBanner>}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <StatCard label="Tracked Tyres" value={stats.totalTyres} />
        <StatCard label="Brand New (Case 1)" value={stats.brandNew} />
        <StatCard label="Retreaded (Case 2+)" value={stats.retreaded} />
        <StatCard label="Total Case Records" value={stats.totalCases} />
      </div>

      {/* Add / Edit Tyre Form */}
      {showTyreForm && (
        <form
          onSubmit={handleSaveTyre}
          className="bg-white border border-slate-300 rounded-lg p-5 space-y-4"
        >
          <h2 className="text-sm font-semibold text-slate-900">
            {editingTyreId ? 'Edit Tyre Details' : 'Add Physical Tyre'}
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label htmlFor="tyre-pos" className="block text-xs font-medium text-slate-700 mb-1">
                Position / Label *
              </label>
              <input
                id="tyre-pos"
                type="text"
                required
                value={positionLabel}
                onChange={(e) => setPositionLabel(e.target.value)}
                placeholder="e.g. Front Left"
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="tyre-date" className="block text-xs font-medium text-slate-700 mb-1">
                Purchase Date
              </label>
              <input
                id="tyre-date"
                type="date"
                value={purchaseDate}
                onChange={(e) => setPurchaseDate(e.target.value)}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="tyre-serial" className="block text-xs font-medium text-slate-700 mb-1">
                Serial Number (optional)
              </label>
              <input
                id="tyre-serial"
                type="text"
                value={serialNumber}
                onChange={(e) => setSerialNumber(e.target.value)}
                placeholder="e.g. MRF-90882"
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
              />
            </div>

            {!editingTyreId && (
              <div>
                <label htmlFor="tyre-case" className="block text-xs font-medium text-slate-700 mb-1">
                  Starting Case #
                </label>
                <input
                  id="tyre-case"
                  type="number"
                  min={1}
                  value={initialCaseNumber}
                  onChange={(e) => setInitialCaseNumber(e.target.value)}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-slate-900 focus:outline-none"
                />
              </div>
            )}
          </div>

          <div>
            <label htmlFor="tyre-notes" className="block text-xs font-medium text-slate-700 mb-1">
              Notes (optional)
            </label>
            <input
              id="tyre-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Brand, ply rating, or vendor notes"
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowTyreForm(false)}
              className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingTyre}
              className="rounded-md bg-slate-900 px-4 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
            >
              {savingTyre ? 'Saving…' : 'Save Tyre'}
            </button>
          </div>
        </form>
      )}

      {/* Log Retread / New Case Form */}
      {retreadTarget && (
        <form
          onSubmit={handleLogNewCase}
          className="bg-white border border-slate-900 rounded-lg p-5 space-y-4 shadow-xs"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">
              Log Retread / New Case for {retreadTarget.position_label} (Case{' '}
              {retreadTarget.case_number} → Case {retreadTarget.case_number + 1})
            </h2>
            <button
              type="button"
              onClick={() => setRetreadTarget(null)}
              className="text-xs text-slate-500 hover:text-slate-900 underline cursor-pointer"
            >
              Cancel
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="case-date" className="block text-xs font-medium text-slate-700 mb-1">
                Retread / Resolve Date *
              </label>
              <input
                id="case-date"
                type="date"
                required
                value={caseEventDate}
                onChange={(e) => setCaseEventDate(e.target.value)}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="case-serial" className="block text-xs font-medium text-slate-700 mb-1">
                Serial Number (optional)
              </label>
              <input
                id="case-serial"
                type="text"
                value={caseSerial}
                onChange={(e) => setCaseSerial(e.target.value)}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="case-notes" className="block text-xs font-medium text-slate-700 mb-1">
                Notes (optional)
              </label>
              <input
                id="case-notes"
                type="text"
                value={caseNotes}
                onChange={(e) => setCaseNotes(e.target.value)}
                placeholder="e.g. Hot retread at Thrissur"
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setRetreadTarget(null)}
              className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingCase}
              className="rounded-md bg-slate-900 px-4 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
            >
              {savingCase ? 'Saving…' : `Save Case ${retreadTarget.case_number + 1}`}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="space-y-2">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-20 rounded-lg bg-white border border-slate-200 animate-pulse" />
          ))}
        </div>
      ) : tyres.length === 0 ? (
        <EmptyState
          icon={<Disc className="h-8 w-8" />}
          title="No tyres tracked yet"
          description="Add each physical tyre (e.g. Front Left, Rear Right Inner) to track serial numbers and retread case history."
          action={
            <button
              type="button"
              onClick={openAddTyre}
              className="rounded-md bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 cursor-pointer"
            >
              Add First Tyre
            </button>
          }
        />
      ) : (
        <div className="space-y-3">
          {tyres.map((tyre) => {
            const history = casesByTyre[tyre.id] ?? []
            const isExpanded = Boolean(expandedIds[tyre.id])
            return (
              <div
                key={tyre.id}
                className="bg-white border border-slate-200 rounded-lg p-4 space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-semibold text-slate-900">
                        {tyre.position_label}
                      </span>
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-slate-900 text-white tabular-nums">
                        Case {tyre.case_number}
                      </span>
                      {tyre.serial_number && (
                        <span className="text-xs text-slate-600 font-mono">
                          #{tyre.serial_number}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500">
                      {tyre.purchase_date
                        ? `Purchased ${formatDisplayDate(tyre.purchase_date)}`
                        : 'Purchase date not set'}
                      {tyre.notes ? ` · ${tyre.notes}` : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() => openRetreadModal(tyre)}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 cursor-pointer"
                    >
                      <RotateCw className="h-3.5 w-3.5" />
                      <span>Log New Case</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedIds((prev) => ({
                          ...prev,
                          [tyre.id]: !prev[tyre.id],
                        }))
                      }
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                    >
                      {isExpanded ? (
                        <ChevronDown className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5" />
                      )}
                      <History className="h-3.5 w-3.5" />
                      <span>History ({history.length})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditTyre(tyre)}
                      className="text-xs font-medium text-slate-700 hover:text-slate-900 underline px-1 cursor-pointer"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => setTyreToDelete(tyre)}
                      aria-label={`Delete tyre ${tyre.position_label}`}
                      className="text-slate-400 hover:text-red-600 p-1 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <div className="border-t border-slate-100 pt-3">
                    {history.length === 0 ? (
                      <p className="text-xs text-slate-500">
                        Case {tyre.case_number} active (no earlier case log entries recorded yet).
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {history.map((c) => (
                          <div
                            key={c.id}
                            className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 rounded-md bg-slate-50 border border-slate-100 px-3 py-2 text-xs"
                          >
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-slate-900 tabular-nums">
                                Case {c.case_number}
                              </span>
                              <span className="text-slate-600">
                                {formatDisplayDate(c.event_date)}
                              </span>
                              {c.serial_number && (
                                <span className="font-mono text-slate-500">
                                  #{c.serial_number}
                                </span>
                              )}
                            </div>
                            <span className="text-slate-600">{c.notes || '—'}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      <ConfirmModal
        open={Boolean(tyreToDelete)}
        title={`Delete tyre ${tyreToDelete?.position_label ?? ''}?`}
        description="Removes this tyre and its case history."
        confirmLabel="Delete tyre"
        destructive
        busy={deleting}
        onConfirm={handleDeleteTyre}
        onCancel={() => setTyreToDelete(null)}
      />
    </div>
  )
}
