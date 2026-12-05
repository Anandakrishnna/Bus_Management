import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { useParams } from 'react-router-dom'
import {
  ArrowLeftRight,
  ChevronDown,
  ChevronRight,
  Disc,
  History,
  Pencil,
  Plus,
  RotateCw,
  Trash2,
} from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { supabase } from '../lib/supabase'
import { useRealtimeRefresh } from '../lib/useRealtimeRefresh'
import type { BusTyre, BusTyreCase, BusTyrePosition } from '../types/database'
import { formatDisplayDate, formatINR, getTodayIST } from '../lib/format'
import {
  computeTyreLifecycle,
  computeTyrePositionHistory,
  formatTyreDuration,
  isResoleCase,
  STANDARD_TYRE_POSITIONS,
} from '../lib/tyreLifecycle'
import { ConfirmModal, EmptyState, StatCard, WarningBanner } from '../components/ui'

export function TyresPage() {
  const { busId } = useParams<{ busId: string }>()
  const { buses } = useAuth()
  const bus = buses.find((b) => b.id === busId)
  const todayIST = getTodayIST()

  const [tyres, setTyres] = useState<BusTyre[]>([])
  const [casesByTyre, setCasesByTyre] = useState<Record<string, BusTyreCase[]>>({})
  const [positionsByTyre, setPositionsByTyre] = useState<Record<string, BusTyrePosition[]>>({})
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({})
  const [loading, setLoading] = useState(true)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [toastMsg, setToastMsg] = useState<string | null>(null)

  // Add/Edit tyre form
  const [showTyreForm, setShowTyreForm] = useState(false)
  const [editingTyreId, setEditingTyreId] = useState<string | null>(null)
  const [positionLabel, setPositionLabel] = useState('')
  const [purchaseDate, setPurchaseDate] = useState('')
  const [purchaseAmount, setPurchaseAmount] = useState('')
  const [serialNumber, setSerialNumber] = useState('')
  const [notes, setNotes] = useState('')
  const [hasInitialResole, setHasInitialResole] = useState(false)
  const [initialResoleDate, setInitialResoleDate] = useState(todayIST)
  const [initialResoleAmount, setInitialResoleAmount] = useState('')
  const [initialResoleNotes, setInitialResoleNotes] = useState('')
  const [savingTyre, setSavingTyre] = useState(false)

  // Add Resole / New Case form
  const [retreadTarget, setRetreadTarget] = useState<BusTyre | null>(null)
  const [caseEventDate, setCaseEventDate] = useState(todayIST)
  const [caseAmount, setCaseAmount] = useState('')
  const [caseSerial, setCaseSerial] = useState('')
  const [caseNotes, setCaseNotes] = useState('')
  const [savingCase, setSavingCase] = useState(false)

  // Inline Edit Case/Resole
  const [editingCase, setEditingCase] = useState<BusTyreCase | null>(null)
  const [editCaseDate, setEditCaseDate] = useState('')
  const [editCaseAmount, setEditCaseAmount] = useState('')
  const [editCaseNotes, setEditCaseNotes] = useState('')
  const [savingCaseEdit, setSavingCaseEdit] = useState(false)

  // Change Position form
  const [positionTarget, setPositionTarget] = useState<BusTyre | null>(null)
  const [newPosLabel, setNewPosLabel] = useState('')
  const [posChangeDate, setPosChangeDate] = useState(todayIST)
  const [posChangeNotes, setPosChangeNotes] = useState('')
  const [savingPosition, setSavingPosition] = useState(false)

  // Inline Edit Position entry
  const [editingPos, setEditingPos] = useState<BusTyrePosition | null>(null)
  const [editPosDate, setEditPosDate] = useState('')
  const [editPosNotes, setEditPosNotes] = useState('')
  const [savingPosEdit, setSavingPosEdit] = useState(false)

  // Delete confirmation
  const [tyreToDelete, setTyreToDelete] = useState<BusTyre | null>(null)
  const [deleting, setDeleting] = useState(false)

  const loadTyres = useCallback(async () => {
    if (!busId) return
    setLoading(true)
    setErrorMsg(null)
    try {
      const [tyresRes, casesRes, positionsRes] = await Promise.all([
        supabase
          .from('bus_tyres')
          .select('*')
          .eq('bus_id', busId)
          .order('position_label', { ascending: true }),
        supabase
          .from('bus_tyre_cases')
          .select('*')
          .eq('bus_id', busId)
          .order('case_number', { ascending: true }),
        supabase
          .from('bus_tyre_positions')
          .select('*')
          .eq('bus_id', busId)
          .order('changed_date', { ascending: true }),
      ])

      if (tyresRes.error || casesRes.error || positionsRes.error) {
        setErrorMsg(
          tyresRes.error?.message ||
            casesRes.error?.message ||
            positionsRes.error?.message ||
            'Failed to load tyres.'
        )
        return
      }

      const grouped: Record<string, BusTyreCase[]> = {}
      for (const c of (casesRes.data ?? []) as BusTyreCase[]) {
        if (!grouped[c.tyre_id]) grouped[c.tyre_id] = []
        grouped[c.tyre_id].push(c)
      }

      const groupedPos: Record<string, BusTyrePosition[]> = {}
      for (const p of (positionsRes.data ?? []) as BusTyrePosition[]) {
        if (!groupedPos[p.tyre_id]) groupedPos[p.tyre_id] = []
        groupedPos[p.tyre_id].push(p)
      }

      setTyres((tyresRes.data ?? []) as BusTyre[])
      setCasesByTyre(grouped)
      setPositionsByTyre(groupedPos)
    } finally {
      setLoading(false)
    }
  }, [busId])

  useEffect(() => {
    void loadTyres()
  }, [loadTyres])

  useRealtimeRefresh(`tyres-${busId ?? 'none'}`, Boolean(busId), loadTyres)

  const lifecyclesByTyre = useMemo(() => {
    const map: Record<string, ReturnType<typeof computeTyreLifecycle>> = {}
    for (const tyre of tyres) {
      map[tyre.id] = computeTyreLifecycle(tyre, casesByTyre[tyre.id] ?? [], todayIST)
    }
    return map
  }, [casesByTyre, todayIST, tyres])

  const positionHistoryByTyre = useMemo(() => {
    const map: Record<string, ReturnType<typeof computeTyrePositionHistory>> = {}
    for (const tyre of tyres) {
      map[tyre.id] = computeTyrePositionHistory(tyre, positionsByTyre[tyre.id] ?? [], todayIST)
    }
    return map
  }, [positionsByTyre, todayIST, tyres])

  const stats = useMemo(() => {
    const totalTyres = tyres.length
    const brandNew = tyres.filter((t) => t.case_number === 1).length
    const resoled = tyres.filter((t) => t.case_number > 1).length
    const totalLifetimeSpend = tyres.reduce(
      (sum, t) => sum + (lifecyclesByTyre[t.id]?.totalLifecycleCost ?? 0),
      0
    )
    return { totalTyres, brandNew, resoled, totalLifetimeSpend }
  }, [lifecyclesByTyre, tyres])

  const openAddTyre = () => {
    setEditingTyreId(null)
    setPositionLabel('')
    setPurchaseDate('')
    setPurchaseAmount('')
    setSerialNumber('')
    setNotes('')
    setHasInitialResole(false)
    setInitialResoleDate(todayIST)
    setInitialResoleAmount('')
    setInitialResoleNotes('')
    setShowTyreForm(true)
    setRetreadTarget(null)
    setPositionTarget(null)
    setEditingCase(null)
    setEditingPos(null)
    setErrorMsg(null)
  }

  const openEditTyre = (tyre: BusTyre) => {
    setEditingTyreId(tyre.id)
    setPositionLabel(tyre.position_label)
    setPurchaseDate(tyre.purchase_date ?? '')
    setPurchaseAmount(tyre.purchase_amount != null ? String(tyre.purchase_amount) : '')
    setSerialNumber(tyre.serial_number ?? '')
    setNotes(tyre.notes ?? '')
    setHasInitialResole(false)
    setShowTyreForm(true)
    setRetreadTarget(null)
    setPositionTarget(null)
    setEditingCase(null)
    setEditingPos(null)
    setErrorMsg(null)
  }

  const handleSaveTyre = async (e: FormEvent) => {
    e.preventDefault()
    if (!busId || !positionLabel.trim()) return
    setErrorMsg(null)
    setToastMsg(null)

    const parsedPurchaseAmt =
      purchaseAmount.trim() === '' ? null : Number.parseFloat(purchaseAmount)
    if (
      parsedPurchaseAmt !== null &&
      (!Number.isFinite(parsedPurchaseAmt) || parsedPurchaseAmt < 0)
    ) {
      setErrorMsg('Enter a valid non-negative purchase amount.')
      return
    }

    let parsedResoleAmt = 0
    if (!editingTyreId && hasInitialResole) {
      if (!initialResoleDate) {
        setErrorMsg('Date of resole is required when marking tyre as resoled.')
        return
      }
      parsedResoleAmt =
        initialResoleAmount.trim() === '' ? Number.NaN : Number.parseFloat(initialResoleAmount)
      if (!Number.isFinite(parsedResoleAmt) || parsedResoleAmt < 0) {
        setErrorMsg('Enter a valid resole amount.')
        return
      }
    }

    setSavingTyre(true)
    try {
      if (editingTyreId) {
        const { error } = await supabase
          .from('bus_tyres')
          .update({
            position_label: positionLabel.trim(),
            purchase_date: purchaseDate || null,
            purchase_amount: parsedPurchaseAmt,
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
        const initialCasesCount = hasInitialResole ? 2 : 1
        const { data: inserted, error } = await supabase
          .from('bus_tyres')
          .insert({
            bus_id: busId,
            position_label: positionLabel.trim(),
            purchase_date: purchaseDate || null,
            purchase_amount: parsedPurchaseAmt,
            serial_number: serialNumber.trim() || null,
            case_number: initialCasesCount,
            notes: notes.trim() || null,
          })
          .select('*')
          .single()

        if (error || !inserted) {
          setErrorMsg(error?.message ?? 'Failed to add tyre.')
          return
        }

        const initialCases: Array<{
          tyre_id: string
          bus_id: string
          case_number: number
          case_type: 'initial' | 'resole'
          event_date: string
          amount: number
          serial_number: string | null
          notes: string | null
        }> = [
          {
            tyre_id: inserted.id,
            bus_id: busId,
            case_number: 1,
            case_type: 'initial',
            event_date: purchaseDate || todayIST,
            amount: 0,
            serial_number: serialNumber.trim() || null,
            notes: notes.trim() || 'Original fitment',
          },
        ]

        if (hasInitialResole) {
          initialCases.push({
            tyre_id: inserted.id,
            bus_id: busId,
            case_number: 2,
            case_type: 'resole',
            event_date: initialResoleDate,
            amount: parsedResoleAmt,
            serial_number: serialNumber.trim() || null,
            notes: initialResoleNotes.trim() || '1st Resole',
          })
        }

        const { error: caseErr } = await supabase.from('bus_tyre_cases').insert(initialCases)
        if (caseErr) {
          setErrorMsg(caseErr.message)
          return
        }

        const { error: posErr } = await supabase.from('bus_tyre_positions').insert({
          tyre_id: inserted.id,
          bus_id: busId,
          position_label: positionLabel.trim(),
          changed_date: purchaseDate || todayIST,
          notes: 'Initial fitment position',
        })
        if (posErr) {
          setErrorMsg(posErr.message)
          return
        }

        if (hasInitialResole) {
          setExpandedIds((prev) => ({ ...prev, [inserted.id]: true }))
          setToastMsg(`Added tyre ${positionLabel.trim()} with 1st Resole (${formatINR(parsedResoleAmt)}).`)
        } else {
          setToastMsg(`Added tyre ${positionLabel.trim()} (Case 1).`)
        }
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
    setCaseAmount('')
    setCaseSerial(tyre.serial_number ?? '')
    setCaseNotes('')
    setShowTyreForm(false)
    setPositionTarget(null)
    setEditingCase(null)
    setEditingPos(null)
    setErrorMsg(null)
  }

  const openPositionModal = (tyre: BusTyre) => {
    setPositionTarget(tyre)
    setNewPosLabel('')
    setPosChangeDate(todayIST)
    setPosChangeNotes('')
    setShowTyreForm(false)
    setRetreadTarget(null)
    setEditingCase(null)
    setEditingPos(null)
    setErrorMsg(null)
  }

  const handleChangePosition = async (e: FormEvent) => {
    e.preventDefault()
    if (!busId || !positionTarget) return
    const trimmedNewPos = newPosLabel.trim()
    if (!trimmedNewPos) return
    setErrorMsg(null)
    setToastMsg(null)

    if (trimmedNewPos.toLowerCase() === positionTarget.position_label.trim().toLowerCase()) {
      setErrorMsg('Choose a different wheel position than the current one.')
      return
    }

    setSavingPosition(true)
    try {
      const existingPos = positionsByTyre[positionTarget.id] ?? []
      if (existingPos.length === 0) {
        const { error: seedPosErr } = await supabase.from('bus_tyre_positions').insert({
          tyre_id: positionTarget.id,
          bus_id: busId,
          position_label: positionTarget.position_label,
          changed_date: positionTarget.purchase_date || todayIST,
          notes: 'Prior position record',
        })
        if (seedPosErr) {
          setErrorMsg(seedPosErr.message)
          return
        }
      }

      const { error: insertPosErr } = await supabase.from('bus_tyre_positions').insert({
        tyre_id: positionTarget.id,
        bus_id: busId,
        position_label: trimmedNewPos,
        changed_date: posChangeDate || todayIST,
        notes: posChangeNotes.trim() || null,
      })
      if (insertPosErr) {
        setErrorMsg(insertPosErr.message)
        return
      }

      const { error: updTyreErr } = await supabase
        .from('bus_tyres')
        .update({ position_label: trimmedNewPos })
        .eq('id', positionTarget.id)
      if (updTyreErr) {
        setErrorMsg(updTyreErr.message)
        return
      }

      setExpandedIds((prev) => ({ ...prev, [positionTarget.id]: true }))
      setToastMsg(`Moved tyre from ${positionTarget.position_label} to ${trimmedNewPos}.`)
      setPositionTarget(null)
      await loadTyres()
    } finally {
      setSavingPosition(false)
    }
  }

  const openEditPosModal = (p: BusTyrePosition) => {
    setEditingPos(p)
    setEditPosDate(p.changed_date)
    setEditPosNotes(p.notes ?? '')
    setErrorMsg(null)
  }

  const handleSavePosEdit = async (e: FormEvent) => {
    e.preventDefault()
    if (!editingPos) return
    setErrorMsg(null)
    setSavingPosEdit(true)
    try {
      const { error } = await supabase
        .from('bus_tyre_positions')
        .update({
          changed_date: editPosDate,
          notes: editPosNotes.trim() || null,
        })
        .eq('id', editingPos.id)
      if (error) {
        setErrorMsg(error.message)
        return
      }
      setEditingPos(null)
      setToastMsg(`Updated position record (${editingPos.position_label}).`)
      await loadTyres()
    } finally {
      setSavingPosEdit(false)
    }
  }

  const handleLogNewCase = async (e: FormEvent) => {
    e.preventDefault()
    if (!busId || !retreadTarget) return
    setErrorMsg(null)
    setToastMsg(null)

    const parsedAmount = caseAmount.trim() === '' ? Number.NaN : Number.parseFloat(caseAmount)
    if (!Number.isFinite(parsedAmount) || parsedAmount < 0) {
      setErrorMsg('Enter a valid non-negative resole amount.')
      return
    }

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
          case_type: retreadTarget.case_number > 1 ? 'resole' : 'initial',
          event_date: retreadTarget.purchase_date || todayIST,
          amount: 0,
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
        case_type: 'resole',
        event_date: caseEventDate || todayIST,
        amount: parsedAmount,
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
      setToastMsg(
        `Logged Resole (Case ${nextCase}, ${formatINR(parsedAmount)}) for ${retreadTarget.position_label}.`
      )
      setRetreadTarget(null)
      await loadTyres()
    } finally {
      setSavingCase(false)
    }
  }

  const openEditCaseModal = (c: BusTyreCase) => {
    setEditingCase(c)
    setEditCaseDate(c.event_date)
    setEditCaseAmount(String(Number(c.amount) || 0))
    setEditCaseNotes(c.notes ?? '')
    setErrorMsg(null)
  }

  const handleSaveCaseEdit = async (e: FormEvent) => {
    e.preventDefault()
    if (!editingCase) return
    setErrorMsg(null)
    const parsedAmt =
      isResoleCase(editingCase)
        ? editCaseAmount.trim() === ''
          ? 0
          : Number.parseFloat(editCaseAmount)
        : 0
    if (!Number.isFinite(parsedAmt) || parsedAmt < 0) {
      setErrorMsg('Enter a valid non-negative amount.')
      return
    }

    setSavingCaseEdit(true)
    try {
      const { error } = await supabase
        .from('bus_tyre_cases')
        .update({
          event_date: editCaseDate,
          amount: parsedAmt,
          notes: editCaseNotes.trim() || null,
        })
        .eq('id', editingCase.id)

      if (error) {
        setErrorMsg(error.message)
        return
      }
      setEditingCase(null)
      setToastMsg(`Updated Case ${editingCase.case_number} record.`)
      await loadTyres()
    } finally {
      setSavingCaseEdit(false)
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
            Track each physical tyre from purchase through every resole with date, cost, and whole-life duration.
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
        <StatCard label="Resoled (Case 2+)" value={stats.resoled} />
        <StatCard label="Total Tyre Life Spend" value={formatINR(stats.totalLifetimeSpend)} />
      </div>

      <datalist id="bus-tyre-positions">
        {STANDARD_TYRE_POSITIONS.map((pos) => (
          <option key={pos} value={pos} />
        ))}
      </datalist>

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
                list="bus-tyre-positions"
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
              <label htmlFor="tyre-purchase-amt" className="block text-xs font-medium text-slate-700 mb-1">
                Purchase Amount (₹)
              </label>
              <input
                id="tyre-purchase-amt"
                type="number"
                min={0}
                step="0.01"
                value={purchaseAmount}
                onChange={(e) => setPurchaseAmount(e.target.value)}
                placeholder="e.g. 22000"
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-slate-900 focus:outline-none"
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

          {!editingTyreId && (
            <div className="rounded-md border border-slate-200 bg-slate-50 p-3 space-y-3">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={hasInitialResole}
                  onChange={(e) => setHasInitialResole(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-slate-900 focus:ring-slate-900"
                />
                <span>Tyre has already been resoled (add Date of Resole &amp; Amount)</span>
              </label>

              {hasInitialResole && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label htmlFor="init-resole-date" className="block text-xs font-medium text-slate-700 mb-1">
                      Date of Resole *
                    </label>
                    <input
                      id="init-resole-date"
                      type="date"
                      required
                      value={initialResoleDate}
                      onChange={(e) => setInitialResoleDate(e.target.value)}
                      className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="init-resole-amt" className="block text-xs font-medium text-slate-700 mb-1">
                      Resole Amount (₹) *
                    </label>
                    <input
                      id="init-resole-amt"
                      type="number"
                      min={0}
                      step="0.01"
                      required
                      value={initialResoleAmount}
                      onChange={(e) => setInitialResoleAmount(e.target.value)}
                      placeholder="e.g. 8500"
                      className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums focus:border-slate-900 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="init-resole-notes" className="block text-xs font-medium text-slate-700 mb-1">
                      Resole Notes (optional)
                    </label>
                    <input
                      id="init-resole-notes"
                      type="text"
                      value={initialResoleNotes}
                      onChange={(e) => setInitialResoleNotes(e.target.value)}
                      placeholder="e.g. Hot retread"
                      className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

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

      {/* Change Position Form */}
      {positionTarget && (
        <form
          onSubmit={handleChangePosition}
          className="bg-white border border-slate-900 rounded-lg p-5 space-y-4 shadow-xs"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Change Position — Currently {positionTarget.position_label}
                {positionTarget.serial_number ? ` (#${positionTarget.serial_number})` : ''}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Logs the wheel rotation date so time run on each position stays preserved in tyre history.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPositionTarget(null)}
              className="text-xs text-slate-500 hover:text-slate-900 underline cursor-pointer"
            >
              Cancel
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="new-tyre-pos" className="block text-xs font-medium text-slate-700 mb-1">
                New Position *
              </label>
              <input
                id="new-tyre-pos"
                type="text"
                list="bus-tyre-positions"
                required
                value={newPosLabel}
                onChange={(e) => setNewPosLabel(e.target.value)}
                placeholder="e.g. Rear Left Inner"
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="pos-change-date" className="block text-xs font-medium text-slate-700 mb-1">
                Position Change Date *
              </label>
              <input
                id="pos-change-date"
                type="date"
                required
                value={posChangeDate}
                onChange={(e) => setPosChangeDate(e.target.value)}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="pos-change-notes" className="block text-xs font-medium text-slate-700 mb-1">
                Rotation Notes (optional)
              </label>
              <input
                id="pos-change-notes"
                type="text"
                value={posChangeNotes}
                onChange={(e) => setPosChangeNotes(e.target.value)}
                placeholder="e.g. Rotated for even wear"
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {STANDARD_TYRE_POSITIONS.map((pos) => {
              const isSameAsCurrent =
                pos.toLowerCase() === positionTarget.position_label.trim().toLowerCase()
              const isSelected = pos.toLowerCase() === newPosLabel.trim().toLowerCase()
              return (
                <button
                  key={pos}
                  type="button"
                  disabled={isSameAsCurrent}
                  onClick={() => setNewPosLabel(pos)}
                  className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                    isSelected
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {pos}
                  {isSameAsCurrent ? ' (Current)' : ''}
                </button>
              )
            })}
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setPositionTarget(null)}
              className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingPosition}
              className="rounded-md bg-slate-900 px-4 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
            >
              {savingPosition ? 'Saving…' : 'Save Position Change'}
            </button>
          </div>
        </form>
      )}

      {/* Add Resole / New Case Form */}
      {retreadTarget && (
        <form
          onSubmit={handleLogNewCase}
          className="bg-white border border-slate-900 rounded-lg p-5 space-y-4 shadow-xs"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">
              Add Resole for {retreadTarget.position_label} (Case{' '}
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

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label htmlFor="case-date" className="block text-xs font-medium text-slate-700 mb-1">
                Date of Resole *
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
              <label htmlFor="case-amount" className="block text-xs font-medium text-slate-700 mb-1">
                Resole Amount (₹) *
              </label>
              <input
                id="case-amount"
                type="number"
                min={0}
                step="0.01"
                required
                value={caseAmount}
                onChange={(e) => setCaseAmount(e.target.value)}
                placeholder="e.g. 8500"
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-slate-900 focus:outline-none"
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
              {savingCase ? 'Saving…' : `Save Resole (Case ${retreadTarget.case_number + 1})`}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="space-y-2">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-24 rounded-lg bg-white border border-slate-200 animate-pulse" />
          ))}
        </div>
      ) : tyres.length === 0 ? (
        <EmptyState
          icon={<Disc className="h-8 w-8" />}
          title="No tyres tracked yet"
          description="Add each physical tyre (e.g. Front Left, Rear Right Inner) to track purchase cost, resoling dates, amounts, and total tyre life."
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
            const posRecords = positionsByTyre[tyre.id] ?? []
            const lifecycle = lifecyclesByTyre[tyre.id]
            const posHistory = positionHistoryByTyre[tyre.id]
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
                      <span
                        className={`text-[11px] font-medium px-2 py-0.5 rounded ${
                          lifecycle.resoleCount > 0
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {lifecycle.resoleCount > 0
                          ? `Resoled ${lifecycle.resoleCount}×`
                          : 'Original'}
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
                      {tyre.purchase_amount != null && Number(tyre.purchase_amount) > 0
                        ? ` (${formatINR(Number(tyre.purchase_amount))})`
                        : ''}
                      {lifecycle.lastResoleDate
                        ? ` · Last resole ${formatDisplayDate(lifecycle.lastResoleDate)}`
                        : ''}
                      {tyre.notes ? ` · ${tyre.notes}` : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() => openPositionModal(tyre)}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 cursor-pointer"
                    >
                      <ArrowLeftRight className="h-3.5 w-3.5" />
                      <span>Change Position</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openRetreadModal(tyre)}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 cursor-pointer"
                    >
                      <RotateCw className="h-3.5 w-3.5" />
                      <span>Add Resole</span>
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
                      <span>Life History ({lifecycle.stages.length})</span>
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

                {/* Whole-life summary strip */}
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 rounded-md bg-slate-50 border border-slate-100 px-3 py-2 text-xs">
                  <div>
                    <p className="text-[10px] font-medium uppercase tracking-wider text-slate-500">
                      Total Life
                    </p>
                    <p className="font-semibold text-slate-900 tabular-nums mt-0.5">
                      {lifecycle.totalAgeDays !== null
                        ? `${formatTyreDuration(lifecycle.totalAgeDays)} (${lifecycle.totalAgeDays}d)`
                        : '—'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] font-medium uppercase tracking-wider text-slate-500">
                      Current Position
                    </p>
                    <p className="font-semibold text-slate-900 tabular-nums mt-0.5">
                      {posHistory.currentPositionDays !== null
                        ? `${formatTyreDuration(posHistory.currentPositionDays)} (${posHistory.currentPositionDays}d)`
                        : '—'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] font-medium uppercase tracking-wider text-slate-500">
                      Current Tread
                    </p>
                    <p className="font-semibold text-slate-900 tabular-nums mt-0.5">
                      {lifecycle.currentStageDays !== null
                        ? `${formatTyreDuration(lifecycle.currentStageDays)} (${lifecycle.currentStageDays}d)`
                        : '—'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] font-medium uppercase tracking-wider text-slate-500">
                      Resoles Cost
                    </p>
                    <p className="font-semibold text-slate-900 tabular-nums mt-0.5">
                      {formatINR(lifecycle.resoleCostTotal)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] font-medium uppercase tracking-wider text-slate-500">
                      Whole-Life Spend
                    </p>
                    <p className="font-semibold text-slate-900 tabular-nums mt-0.5">
                      {formatINR(lifecycle.totalLifecycleCost)}
                    </p>
                  </div>
                </div>

                {isExpanded && (
                  <div className="border-t border-slate-100 pt-3 space-y-4">
                    {/* Time Run by Position */}
                    <div className="space-y-2">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                        Time Run by Position ({posHistory.durationsByPosition.length}{' '}
                        {posHistory.durationsByPosition.length === 1 ? 'position' : 'positions'})
                      </p>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                        {posHistory.durationsByPosition.map((d) => (
                          <div
                            key={d.positionLabel}
                            className="rounded-md border border-slate-200 bg-white px-3 py-2 text-xs space-y-1.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-slate-900 truncate">
                                {d.positionLabel}
                              </span>
                              <span className="text-[11px] font-medium text-slate-700 tabular-nums shrink-0">
                                {formatTyreDuration(d.totalDays)} ({d.totalDays}d)
                              </span>
                            </div>
                            <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                              <div
                                className={`h-full rounded-full ${
                                  d.isCurrent ? 'bg-slate-900' : 'bg-slate-400'
                                }`}
                                style={{ width: `${Math.min(100, Math.max(4, d.sharePercent))}%` }}
                              />
                            </div>
                            <div className="flex items-center justify-between text-[10px] text-slate-500">
                              <span>
                                {d.isCurrent ? 'Current position' : 'Previous position'}
                                {d.stintsCount > 1 ? ` · ${d.stintsCount} stints` : ''}
                              </span>
                              <span className="tabular-nums">{d.sharePercent}% of life</span>
                            </div>
                          </div>
                        ))}
                      </div>

                      <div className="space-y-1.5">
                        {posHistory.intervals.map((iv, idx) => {
                          const rawPos = iv.id ? posRecords.find((p) => p.id === iv.id) : undefined
                          const isEditingThisPos = Boolean(
                            rawPos && editingPos && editingPos.id === rawPos.id
                          )
                          return (
                            <div
                              key={iv.id ?? `synth-pos-${idx}`}
                              className="rounded-md bg-slate-50 border border-slate-100 px-3 py-1.5 text-xs space-y-2"
                            >
                              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-semibold text-slate-900">
                                    {iv.positionLabel}
                                  </span>
                                  <span className="text-slate-600">
                                    {iv.startDate ? formatDisplayDate(iv.startDate) : 'Date not set'} →{' '}
                                    {iv.endDate ? formatDisplayDate(iv.endDate) : 'Present'}
                                  </span>
                                  {iv.durationDays !== null && (
                                    <span className="text-[11px] px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-700 tabular-nums">
                                      {iv.isCurrent
                                        ? `Current · ${formatTyreDuration(iv.durationDays)} (${iv.durationDays}d)`
                                        : `Ran ${formatTyreDuration(iv.durationDays)} (${iv.durationDays}d)`}
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-center gap-2">
                                  <span className="text-slate-600">{iv.notes || '—'}</span>
                                  {rawPos && (
                                    <button
                                      type="button"
                                      onClick={() => openEditPosModal(rawPos)}
                                      aria-label={`Edit position ${iv.positionLabel}`}
                                      className="text-slate-500 hover:text-slate-900 cursor-pointer"
                                    >
                                      <Pencil className="h-3.5 w-3.5" />
                                    </button>
                                  )}
                                </div>
                              </div>

                              {isEditingThisPos && (
                                <form
                                  onSubmit={handleSavePosEdit}
                                  className="border-t border-slate-200 pt-2 grid grid-cols-1 sm:grid-cols-3 gap-2 items-end"
                                >
                                  <div>
                                    <label className="block text-[11px] font-medium text-slate-700 mb-0.5">
                                      Change Date
                                    </label>
                                    <input
                                      type="date"
                                      required
                                      value={editPosDate}
                                      onChange={(e) => setEditPosDate(e.target.value)}
                                      className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[11px] font-medium text-slate-700 mb-0.5">
                                      Notes
                                    </label>
                                    <input
                                      type="text"
                                      value={editPosNotes}
                                      onChange={(e) => setEditPosNotes(e.target.value)}
                                      className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                                    />
                                  </div>
                                  <div className="flex gap-1.5 justify-end">
                                    <button
                                      type="button"
                                      onClick={() => setEditingPos(null)}
                                      className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-700 cursor-pointer"
                                    >
                                      Cancel
                                    </button>
                                    <button
                                      type="submit"
                                      disabled={savingPosEdit}
                                      className="rounded bg-slate-900 px-2.5 py-1 text-xs font-medium text-white disabled:opacity-50 cursor-pointer"
                                    >
                                      {savingPosEdit ? 'Saving…' : 'Save'}
                                    </button>
                                  </div>
                                </form>
                              )}
                            </div>
                          )
                        })}
                      </div>
                    </div>

                    {/* Tread & Resole Life Stages */}
                    <div className="space-y-2">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                        Tread &amp; Resole Life Stages
                      </p>
                    {lifecycle.stages.map((stage) => {
                      const rawCase = stage.id ? history.find((h) => h.id === stage.id) : undefined
                      const isEditingThisCase = Boolean(
                        rawCase && editingCase && editingCase.id === rawCase.id
                      )
                      return (
                        <div
                          key={stage.id ?? `synth-${stage.caseNumber}`}
                          className="rounded-md bg-slate-50 border border-slate-100 px-3 py-2 text-xs space-y-2"
                        >
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-semibold text-slate-900 tabular-nums">
                                Case {stage.caseNumber} · {stage.stageLabel}
                              </span>
                              <span className="text-slate-600">
                                {stage.eventDate ? formatDisplayDate(stage.eventDate) : 'Date not set'}
                              </span>
                              {stage.durationDays !== null && (
                                <span className="text-[11px] px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-700 tabular-nums">
                                  {stage.isActiveStage
                                    ? `Active ${formatTyreDuration(stage.durationDays)}`
                                    : `Ran ${formatTyreDuration(stage.durationDays)}`}
                                </span>
                              )}
                              {stage.serialNumber && (
                                <span className="font-mono text-slate-500">
                                  #{stage.serialNumber}
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-3">
                              <span className="font-semibold text-slate-900 tabular-nums">
                                {stage.amount > 0 || (rawCase && isResoleCase(rawCase))
                                  ? formatINR(stage.amount)
                                  : '—'}
                              </span>
                              <span className="text-slate-600">{stage.notes || '—'}</span>
                              {rawCase && (
                                <button
                                  type="button"
                                  onClick={() => openEditCaseModal(rawCase)}
                                  aria-label={`Edit Case ${stage.caseNumber}`}
                                  className="text-slate-500 hover:text-slate-900 cursor-pointer"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          </div>

                          {isEditingThisCase && (
                            <form
                              onSubmit={handleSaveCaseEdit}
                              className="border-t border-slate-200 pt-2 grid grid-cols-1 sm:grid-cols-4 gap-2 items-end"
                            >
                              <div>
                                <label className="block text-[11px] font-medium text-slate-700 mb-0.5">
                                  Date
                                </label>
                                <input
                                  type="date"
                                  required
                                  value={editCaseDate}
                                  onChange={(e) => setEditCaseDate(e.target.value)}
                                  className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                                />
                              </div>
                              {rawCase && isResoleCase(rawCase) && (
                                <div>
                                  <label className="block text-[11px] font-medium text-slate-700 mb-0.5">
                                    Resole Amount (₹)
                                  </label>
                                  <input
                                    type="number"
                                    min={0}
                                    step="0.01"
                                    value={editCaseAmount}
                                    onChange={(e) => setEditCaseAmount(e.target.value)}
                                    className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs tabular-nums"
                                  />
                                </div>
                              )}
                              <div>
                                <label className="block text-[11px] font-medium text-slate-700 mb-0.5">
                                  Notes
                                </label>
                                <input
                                  type="text"
                                  value={editCaseNotes}
                                  onChange={(e) => setEditCaseNotes(e.target.value)}
                                  className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                                />
                              </div>
                              <div className="flex gap-1.5 justify-end">
                                <button
                                  type="button"
                                  onClick={() => setEditingCase(null)}
                                  className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-700 cursor-pointer"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="submit"
                                  disabled={savingCaseEdit}
                                  className="rounded bg-slate-900 px-2.5 py-1 text-xs font-medium text-white disabled:opacity-50 cursor-pointer"
                                >
                                  {savingCaseEdit ? 'Saving…' : 'Save'}
                                </button>
                              </div>
                            </form>
                          )}
                        </div>
                      )
                    })}
                    <p className="text-[11px] text-slate-500 pt-1">
                      Whole Life Summary: {lifecycle.stages.length} stage(s) · {lifecycle.resoleCount}{' '}
                      resole(s) · {posHistory.durationsByPosition.length}{' '}
                      {posHistory.durationsByPosition.length === 1 ? 'position' : 'positions'} · Total
                      age {lifecycle.totalAgeDays !== null ? `${lifecycle.totalAgeDays} days` : '—'} ·
                      Total spend {formatINR(lifecycle.totalLifecycleCost)}
                    </p>
                    </div>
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
        description="Removes this tyre and its resole history."
        confirmLabel="Delete tyre"
        destructive
        busy={deleting}
        onConfirm={handleDeleteTyre}
        onCancel={() => setTyreToDelete(null)}
      />
    </div>
  )
}
