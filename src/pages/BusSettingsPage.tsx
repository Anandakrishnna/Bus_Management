import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Check, Clock, Download, Eye, EyeOff, FileSpreadsheet, KeyRound, Trash2, UserPlus, Users, X } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { supabase } from '../lib/supabase'
import { useRealtimeRefresh } from '../lib/useRealtimeRefresh'
import { formatINR, getCurrentMonthIST, getMonthDateBounds } from '../lib/format'
import { downloadMonthlyExcelReport } from '../lib/monthlyExcelExport'
import { downloadMonthlySheetsPdf } from '../lib/sheetPdfExport'
import type {
  BusBreakExpense,
  BusInsurance,
  BusMember,
  BusMemberInvite,
  BusRole,
  BusTaxRecord,
  BusTyre,
  BusTyreCase,
  DailySheetComputed,
  DailySheetCustomField,
  MechanicalWork,
  NonMechanicalLabor,
  Profile,
} from '../types/database'
import { ConfirmModal, MonthYearSelect, WarningBanner } from '../components/ui'

export function BusSettingsPage() {
  const { busId } = useParams<{ busId: string }>()
  const navigate = useNavigate()
  const { buses, user, refreshMemberships } = useAuth()
  const bus = buses.find((b) => b.id === busId)

  const [regNo, setRegNo] = useState(bus?.registration_number ?? '')
  const [name, setName] = useState(bus?.name ?? '')
  const [route, setRoute] = useState(bus?.route ?? '')
  const [regYear, setRegYear] = useState(
    bus?.registration_year != null ? String(bus.registration_year) : ''
  )
  const [brakeDate, setBrakeDate] = useState(bus?.brake_date ?? '')
  const [savingBus, setSavingBus] = useState(false)
  const [busMsg, setBusMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null)

  const [members, setMembers] = useState<BusMember[]>([])
  const [invites, setInvites] = useState<BusMemberInvite[]>([])
  const [loadingMembers, setLoadingMembers] = useState(true)
  const [inviteEmail, setInviteEmail] = useState('')
  const [inviteCode, setInviteCode] = useState('')
  const [showInviteCode, setShowInviteCode] = useState(false)
  const [inviteRole, setInviteRole] = useState<BusRole>('manager')
  const [inviting, setInviting] = useState(false)
  const [reviewingInviteId, setReviewingInviteId] = useState<string | null>(null)
  const [memberMsg, setMemberMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(
    null
  )

  const [deleteModalOpen, setDeleteModalOpen] = useState(false)
  const [deletingBus, setDeletingBus] = useState(false)
  const [memberToRemove, setMemberToRemove] = useState<BusMember | null>(null)
  const [removingMember, setRemovingMember] = useState(false)

  const currentMonthIST = getCurrentMonthIST()
  const [exportMonth, setExportMonth] = useState(currentMonthIST)
  const [exporting, setExporting] = useState<'excel' | 'pdf' | null>(null)
  const [exportMsg, setExportMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(
    null
  )

  useEffect(() => {
    if (bus) {
      setRegNo(bus.registration_number)
      setName(bus.name ?? '')
      setRoute(bus.route ?? '')
      setRegYear(bus.registration_year != null ? String(bus.registration_year) : '')
      setBrakeDate(bus.brake_date ?? '')
    }
  }, [bus])

  const loadMembers = useCallback(async () => {
    if (!busId) return
    setLoadingMembers(true)
    try {
      const [ownersRes, managersRes, invitesRes] = await Promise.all([
        supabase.from('bus_owners').select('owner_id, created_at').eq('bus_id', busId),
        supabase.from('bus_managers').select('manager_id, created_at').eq('bus_id', busId),
        supabase.rpc('get_bus_member_invites', { p_bus_id: busId }),
      ])

      const ownerRows = ownersRes.data ?? []
      const managerRows = managersRes.data ?? []
      const userIds = Array.from(
        new Set([
          ...ownerRows.map((r) => String(r.owner_id)),
          ...managerRows.map((r) => String(r.manager_id)),
        ])
      )

      const profileMap = new Map<string, Profile>()
      if (userIds.length > 0) {
        const { data: profilesData } = await supabase
          .from('profiles')
          .select('*')
          .in('id', userIds)
        for (const p of (profilesData ?? []) as Profile[]) {
          profileMap.set(p.id, p)
        }
      }

      const list: BusMember[] = [
        ...ownerRows.map((r) => {
          const uid = String(r.owner_id)
          const prof = profileMap.get(uid)
          return {
            user_id: uid,
            role: 'owner' as const,
            email: prof?.email ?? uid,
            full_name: prof?.full_name ?? null,
            created_at: String(r.created_at),
          }
        }),
        ...managerRows.map((r) => {
          const uid = String(r.manager_id)
          const prof = profileMap.get(uid)
          return {
            user_id: uid,
            role: 'manager' as const,
            email: prof?.email ?? uid,
            full_name: prof?.full_name ?? null,
            created_at: String(r.created_at),
          }
        }),
      ]
      setMembers(list)
      setInvites((invitesRes.data ?? []) as BusMemberInvite[])
    } finally {
      setLoadingMembers(false)
    }
  }, [busId])

  useEffect(() => {
    void loadMembers()
  }, [loadMembers])

  useRealtimeRefresh(`bus-settings-members-${busId ?? 'none'}`, Boolean(busId), loadMembers)

  const handleUpdateBus = async (e: FormEvent) => {
    e.preventDefault()
    if (!busId) return
    setBusMsg(null)
    const parsedYear =
      regYear.trim() === '' ? null : Number.parseInt(regYear, 10)
    if (parsedYear !== null && (!Number.isFinite(parsedYear) || parsedYear < 1980 || parsedYear > 2100)) {
      setBusMsg({ tone: 'error', text: 'Enter a valid vehicle registration year (1980–2100).' })
      return
    }

    setSavingBus(true)
    try {
      const { error } = await supabase
        .from('buses')
        .update({
          registration_number: regNo.trim().toUpperCase(),
          name: name.trim() || null,
          route: route.trim() || null,
          registration_year: parsedYear,
          brake_date: brakeDate || null,
        })
        .eq('id', busId)

      if (error) {
        setBusMsg({ tone: 'error', text: error.message })
        return
      }
      await refreshMemberships()
      setBusMsg({ tone: 'success', text: 'Bus details updated.' })
    } finally {
      setSavingBus(false)
    }
  }

  const handleAddMember = async (e: FormEvent) => {
    e.preventDefault()
    if (!busId) return
    setMemberMsg(null)

    const cleanEmail = inviteEmail.trim().toLowerCase()
    const cleanCode = inviteCode.trim()
    if (cleanCode.length < 4) {
      setMemberMsg({
        tone: 'error',
        text: 'Invite password/code must be at least 4 characters.',
      })
      return
    }

    setInviting(true)
    try {
      const { error } = await supabase.rpc('create_bus_member_invite', {
        p_bus_id: busId,
        p_email: cleanEmail,
        p_role: inviteRole,
        p_code: cleanCode,
      })
      if (error) {
        setMemberMsg({ tone: 'error', text: error.message })
        return
      }
      setInviteEmail('')
      setInviteCode('')
      setMemberMsg({
        tone: 'success',
        text: `Invite created for ${cleanEmail} (${inviteRole === 'owner' ? 'Co-Owner' : 'Manager'}). They can sign in directly with this email and password/code (or use Join Bus) — their request will appear below for you to accept.`,
      })
      await loadMembers()
    } finally {
      setInviting(false)
    }
  }

  const handleReviewInvite = async (invite: BusMemberInvite, approve: boolean) => {
    setMemberMsg(null)
    setReviewingInviteId(invite.id)
    try {
      const { error } = await supabase.rpc('review_bus_member_request', {
        p_invite_id: invite.id,
        p_approve: approve,
      })
      if (error) {
        setMemberMsg({ tone: 'error', text: error.message })
        return
      }
      setMemberMsg({
        tone: 'success',
        text: approve
          ? `Accepted ${invite.invited_email} as ${invite.role === 'owner' ? 'Co-Owner' : 'Manager'}.`
          : `Declined access request from ${invite.invited_email}.`,
      })
      await loadMembers()
      if (approve) {
        await refreshMemberships()
      }
    } finally {
      setReviewingInviteId(null)
    }
  }

  const handleCancelInvite = async (invite: BusMemberInvite) => {
    setMemberMsg(null)
    setReviewingInviteId(invite.id)
    try {
      const { error } = await supabase.rpc('cancel_bus_member_invite', {
        p_invite_id: invite.id,
      })
      if (error) {
        setMemberMsg({ tone: 'error', text: error.message })
        return
      }
      await loadMembers()
    } finally {
      setReviewingInviteId(null)
    }
  }

  const handleRemoveMember = async () => {
    if (!busId || !memberToRemove) return
    setRemovingMember(true)
    setMemberMsg(null)
    try {
      const table = memberToRemove.role === 'owner' ? 'bus_owners' : 'bus_managers'
      const col = memberToRemove.role === 'owner' ? 'owner_id' : 'manager_id'
      const { error } = await supabase
        .from(table)
        .delete()
        .eq('bus_id', busId)
        .eq(col, memberToRemove.user_id)

      if (error) {
        setMemberMsg({ tone: 'error', text: error.message })
        return
      }
      setMemberToRemove(null)
      await loadMembers()
      await refreshMemberships()
    } finally {
      setRemovingMember(false)
    }
  }

  const handleDeleteBus = async () => {
    if (!busId) return
    setDeletingBus(true)
    try {
      const { error } = await supabase.from('buses').delete().eq('id', busId)
      if (error) {
        setBusMsg({ tone: 'error', text: error.message })
        setDeleteModalOpen(false)
        return
      }
      await refreshMemberships()
      navigate('/', { replace: true })
    } finally {
      setDeletingBus(false)
    }
  }

  const fetchMonthlyExportBundle = async () => {
    if (!busId || !bus || !exportMonth) return null
    const { start, end } = getMonthDateBounds(exportMonth)
    const [sheetsRes, mechRes, laborRes, taxRes, insRes, tyreCasesRes, tyrePurchasesRes, breakExpRes] =
      await Promise.all([
        supabase
          .from('daily_sheets_computed')
          .select('*')
          .eq('bus_id', busId)
          .gte('sheet_date', start)
          .lte('sheet_date', end)
          .order('sheet_date', { ascending: true }),
        supabase
          .from('mechanical_works')
          .select('*')
          .eq('bus_id', busId)
          .gte('work_date', start)
          .lte('work_date', end)
          .order('work_date', { ascending: true }),
        supabase
          .from('non_mechanical_labor')
          .select('*')
          .eq('bus_id', busId)
          .gte('work_date', start)
          .lte('work_date', end)
          .order('work_date', { ascending: true }),
        supabase
          .from('bus_tax_records')
          .select('*')
          .eq('bus_id', busId)
          .eq('status', 'paid')
          .gte('paid_date', start)
          .lte('paid_date', end),
        supabase
          .from('bus_insurance')
          .select('*')
          .eq('bus_id', busId)
          .gte('start_date', start)
          .lte('start_date', end),
        supabase
          .from('bus_tyre_cases')
          .select('*')
          .eq('bus_id', busId)
          .gte('event_date', start)
          .lte('event_date', end)
          .order('event_date', { ascending: true }),
        supabase
          .from('bus_tyres')
          .select('*')
          .eq('bus_id', busId)
          .gte('purchase_date', start)
          .lte('purchase_date', end)
          .order('purchase_date', { ascending: true }),
        supabase
          .from('bus_break_expenses')
          .select('*')
          .eq('bus_id', busId)
          .gte('expense_date', start)
          .lte('expense_date', end)
          .order('expense_date', { ascending: true }),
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
      setExportMsg({ tone: 'error', text: firstErr.message })
      return null
    }

    const sheets = (sheetsRes.data ?? []) as DailySheetComputed[]
    const sheetIds = sheets.map((s) => s.id)
    let customFields: DailySheetCustomField[] = []
    if (sheetIds.length > 0) {
      const { data: cfData, error: cfErr } = await supabase
        .from('daily_sheet_custom_fields')
        .select('*')
        .in('sheet_id', sheetIds)
      if (cfErr) {
        setExportMsg({ tone: 'error', text: cfErr.message })
        return null
      }
      customFields = (cfData ?? []) as DailySheetCustomField[]
    }

    return {
      bus,
      yearMonth: exportMonth,
      sheets,
      customFields,
      mechanicalWorks: (mechRes.data ?? []) as MechanicalWork[],
      nonMechanicalLabor: (laborRes.data ?? []) as NonMechanicalLabor[],
      taxRecords: (taxRes.data ?? []) as BusTaxRecord[],
      insurancePolicies: (insRes.data ?? []) as BusInsurance[],
      tyreResoles: (tyreCasesRes.data ?? []) as BusTyreCase[],
      tyrePurchases: (tyrePurchasesRes.data ?? []) as BusTyre[],
      breakExpenses: (breakExpRes.data ?? []) as BusBreakExpense[],
    }
  }

  const handleExportMonthlyExcel = async () => {
    if (!busId || !bus || !exportMonth) return
    setExporting('excel')
    setExportMsg(null)
    try {
      const bundle = await fetchMonthlyExportBundle()
      if (!bundle) return
      const summary = await downloadMonthlyExcelReport(bundle)

      setExportMsg({
        tone: 'success',
        text: `Downloaded Excel for ${exportMonth}: Whole Collection Balance ${formatINR(summary.wholeCollectionBalance)} − Monthly Expenses ${formatINR(summary.totalDeductions)} = Net Balance ${formatINR(summary.finalNetBalance)}.`,
      })
    } finally {
      setExporting(null)
    }
  }

  const handleExportMonthlyPdf = async () => {
    if (!busId || !bus || !exportMonth) return
    setExporting('pdf')
    setExportMsg(null)
    try {
      const bundle = await fetchMonthlyExportBundle()
      if (!bundle) return
      const customFieldsBySheet: Record<string, DailySheetCustomField[]> = {}
      for (const cf of bundle.customFields) {
        if (!cf.sheet_id) continue
        if (!customFieldsBySheet[cf.sheet_id]) customFieldsBySheet[cf.sheet_id] = []
        customFieldsBySheet[cf.sheet_id].push(cf)
      }
      await downloadMonthlySheetsPdf({
        bus: bundle.bus,
        yearMonth: bundle.yearMonth,
        sheets: bundle.sheets,
        customFieldsBySheet,
        mechanicalWorks: bundle.mechanicalWorks,
        nonMechanicalLabor: bundle.nonMechanicalLabor,
        taxRecords: bundle.taxRecords,
        insurancePolicies: bundle.insurancePolicies,
        tyreResoles: bundle.tyreResoles,
        tyrePurchases: bundle.tyrePurchases,
        breakExpenses: bundle.breakExpenses,
      })
      setExportMsg({
        tone: 'success',
        text: `Downloaded PDF report for ${exportMonth}.`,
      })
    } finally {
      setExporting(null)
    }
  }

  const ownerCount = members.filter((m) => m.role === 'owner').length

  return (
    <div className="space-y-6 max-w-3xl">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 tracking-tight">
            Bus Settings & Team
          </h1>
          <p className="text-sm text-slate-500">
            Update bus details and manage co-owners or current-month managers.
          </p>
        </div>
        <Link
          to={`/buses/${busId}`}
          className="text-xs font-medium text-slate-600 hover:text-slate-900 underline"
        >
          ← Back to Dashboard
        </Link>
      </div>

      {/* Bus Details Form */}
      <form
        onSubmit={handleUpdateBus}
        className="bg-white border border-slate-200 rounded-lg p-5 space-y-4"
      >
        <h2 className="text-sm font-semibold text-slate-900">Bus Information</h2>
        {busMsg && <WarningBanner tone={busMsg.tone}>{busMsg.text}</WarningBanner>}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label htmlFor="edit-reg" className="block text-xs font-medium text-slate-700 mb-1">
              Registration No *
            </label>
            <input
              id="edit-reg"
              type="text"
              required
              value={regNo}
              onChange={(e) => setRegNo(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm uppercase focus:border-slate-900 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="edit-name" className="block text-xs font-medium text-slate-700 mb-1">
              Bus Name
            </label>
            <input
              id="edit-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="edit-route" className="block text-xs font-medium text-slate-700 mb-1">
              Route
            </label>
            <input
              id="edit-route"
              type="text"
              value={route}
              onChange={(e) => setRoute(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="edit-reg-year" className="block text-xs font-medium text-slate-700 mb-1">
              Vehicle Registration Year
            </label>
            <input
              id="edit-reg-year"
              type="number"
              min={1980}
              max={2100}
              value={regYear}
              onChange={(e) => setRegYear(e.target.value)}
              placeholder="e.g. 2019"
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-slate-900 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="edit-brake-date" className="block text-xs font-medium text-slate-700 mb-1">
              Break Date (Annual)
            </label>
            <input
              id="edit-brake-date"
              type="date"
              value={brakeDate}
              onChange={(e) => setBrakeDate(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingBus}
            className="rounded-md bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
          >
            {savingBus ? 'Saving…' : 'Save Changes'}
          </button>
        </div>
      </form>

      {/* Team Members */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Users className="h-4 w-4 text-slate-600" />
          <h2 className="text-sm font-semibold text-slate-900">Co-Owners & Managers</h2>
        </div>
        <p className="text-xs text-slate-500">
          Enter the member&apos;s email, role, and a shared invite password/code, then click Add
          Member. When they enter that same email and password/code in their account, an approval
          request arrives here for you to accept.
        </p>

        {memberMsg && <WarningBanner tone={memberMsg.tone}>{memberMsg.text}</WarningBanner>}

        <form onSubmit={handleAddMember} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
          <input
            type="email"
            required
            value={inviteEmail}
            onChange={(e) => setInviteEmail(e.target.value)}
            placeholder="Co-owner / manager email"
            aria-label="Member email"
            className="sm:col-span-4 rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
          />
          <div className="sm:col-span-3 relative">
            <KeyRound className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type={showInviteCode ? 'text' : 'password'}
              required
              minLength={4}
              value={inviteCode}
              onChange={(e) => setInviteCode(e.target.value)}
              placeholder="Invite password / code"
              aria-label="Invite password or code"
              className="w-full rounded-md border border-slate-300 pl-8 pr-9 py-2 text-sm focus:border-slate-900 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setShowInviteCode((v) => !v)}
              aria-label={showInviteCode ? 'Hide invite password' : 'Show invite password'}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              {showInviteCode ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            </button>
          </div>
          <select
            value={inviteRole}
            onChange={(e) => setInviteRole(e.target.value as BusRole)}
            aria-label="Member role"
            className="sm:col-span-3 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
          >
            <option value="manager">Manager (current month sheets only)</option>
            <option value="owner">Co-Owner (full access)</option>
          </select>
          <button
            type="submit"
            disabled={inviting}
            className="sm:col-span-2 inline-flex items-center justify-center gap-1.5 rounded-md bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
          >
            <UserPlus className="h-3.5 w-3.5" />
            <span>{inviting ? 'Saving…' : 'Add Member'}</span>
          </button>
        </form>

        {/* Pending approval requests submitted by invitees */}
        {invites.some((inv) => inv.status === 'requested') && (
          <div className="rounded-lg border border-amber-200 bg-amber-50/70 divide-y divide-amber-200/80">
            <div className="px-3.5 py-2 flex items-center justify-between">
              <p className="text-xs font-semibold text-amber-900 flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5 text-amber-700" />
                <span>Access Requests Waiting for Acceptance</span>
              </p>
              <span className="text-[11px] font-medium text-amber-800">
                {invites.filter((inv) => inv.status === 'requested').length} pending
              </span>
            </div>
            {invites
              .filter((inv) => inv.status === 'requested')
              .map((inv) => {
                const busy = reviewingInviteId === inv.id
                return (
                  <div
                    key={inv.id}
                    className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900 truncate">
                        {inv.requester_name
                          ? `${inv.requester_name} (${inv.invited_email})`
                          : inv.invited_email}
                      </p>
                      <p className="text-[11px] text-amber-900/90">
                        Verified email &amp; code • Requesting{' '}
                        <span className="font-semibold uppercase">
                          {inv.role === 'owner' ? 'Co-Owner' : 'Manager'}
                        </span>{' '}
                        access
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {inv.can_review ? (
                        <>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleReviewInvite(inv, true)}
                            className="inline-flex items-center gap-1 rounded-md bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
                          >
                            <Check className="h-3.5 w-3.5" />
                            <span>Accept</span>
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleReviewInvite(inv, false)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                          >
                            <X className="h-3.5 w-3.5" />
                            <span>Decline</span>
                          </button>
                        </>
                      ) : (
                        <span className="text-xs text-amber-800">Main owner must accept</span>
                      )}
                    </div>
                  </div>
                )
              })}
          </div>
        )}

        {/* Pending invites awaiting code entry */}
        {invites.some((inv) => inv.status === 'invited') && (
          <div className="rounded-lg border border-slate-200 bg-slate-50/60 divide-y divide-slate-200">
            <div className="px-3.5 py-2">
              <p className="text-xs font-semibold text-slate-700">
                Invited Members (Waiting for Email &amp; Password/Code Entry)
              </p>
            </div>
            {invites
              .filter((inv) => inv.status === 'invited')
              .map((inv) => {
                const busy = reviewingInviteId === inv.id
                return (
                  <div
                    key={inv.id}
                    className="px-3.5 py-2 flex items-center justify-between gap-3 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-slate-800 truncate">{inv.invited_email}</p>
                      <p className="text-[11px] uppercase tracking-wider text-slate-500">
                        {inv.role === 'owner' ? 'Co-Owner' : 'Manager'} invite • Waiting for user
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleCancelInvite(inv)}
                      className="text-xs font-medium text-slate-500 hover:text-red-700 disabled:opacity-50 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                )
              })}
          </div>
        )}

        {loadingMembers ? (
          <div className="h-16 bg-slate-50 rounded animate-pulse" />
        ) : (
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-md">
            {members.map((m) => {
              const isLastOwner = m.role === 'owner' && ownerCount <= 1
              const isSelf = m.user_id === user?.id
              return (
                <div
                  key={`${m.role}-${m.user_id}`}
                  className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-sm"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-slate-900 truncate">
                      {m.full_name ? `${m.full_name} (${m.email})` : m.email}
                      {isSelf && <span className="ml-1.5 text-xs text-slate-500">(You)</span>}
                    </p>
                    <p className="text-[11px] uppercase tracking-wider text-slate-500">{m.role}</p>
                  </div>
                  <button
                    type="button"
                    disabled={isLastOwner}
                    title={
                      isLastOwner
                        ? 'A bus must have at least one owner'
                        : `Remove ${m.role}`
                    }
                    onClick={() => setMemberToRemove(m)}
                    className="text-xs font-medium text-red-600 hover:text-red-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                  >
                    Remove
                  </button>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Export Monthly Excel & PDF */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex items-center gap-2">
          <FileSpreadsheet className="h-4 w-4 text-slate-600" />
          <h2 className="text-sm font-semibold text-slate-900">Export Monthly Excel / PDF</h2>
        </div>
        <p className="text-xs text-slate-500">
          Downloads all daily collection sheets for the selected month along with mechanical works,
          other monthly expenses, and the net balance after deducting all expenses from the whole
          collection balance.
        </p>

        {exportMsg && <WarningBanner tone={exportMsg.tone}>{exportMsg.text}</WarningBanner>}

        <div className="flex flex-col sm:flex-row sm:items-end gap-3">
          <div>
            <label htmlFor="export-month" className="block text-xs font-medium text-slate-700 mb-1">
              Select Month &amp; Year
            </label>
            <MonthYearSelect
              id="export-month"
              value={exportMonth}
              onChange={(next) => setExportMonth(next || currentMonthIST)}
              ariaLabel="Export"
            />
          </div>
          <button
            type="button"
            disabled={exporting !== null || !exportMonth}
            onClick={handleExportMonthlyExcel}
            className="inline-flex items-center justify-center gap-1.5 rounded-md bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            <span>{exporting === 'excel' ? 'Preparing Excel…' : 'Export Excel (.xlsx)'}</span>
          </button>
          <button
            type="button"
            disabled={exporting !== null || !exportMonth}
            onClick={handleExportMonthlyPdf}
            className="inline-flex items-center justify-center gap-1.5 rounded-md border border-[#cbd6d1] bg-white px-4 py-2 text-xs font-semibold text-[#0d2621] hover:bg-[#ebf1ee] disabled:opacity-50 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            <span>{exporting === 'pdf' ? 'Preparing PDF…' : 'Export PDF (.pdf)'}</span>
          </button>
        </div>
      </div>

      {/* Danger Zone */}
      <div className="bg-white border border-red-200 rounded-lg p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-red-700">Delete Bus</h2>
          <p className="text-xs text-slate-600 mt-0.5">
            Permanently deletes {bus?.registration_number} and all its sheets, tax, insurance, tyre,
            and mechanical records.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setDeleteModalOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-md border border-red-300 bg-red-50 px-3.5 py-2 text-xs font-medium text-red-700 hover:bg-red-100 cursor-pointer shrink-0"
        >
          <Trash2 className="h-3.5 w-3.5" />
          <span>Delete Bus</span>
        </button>
      </div>

      <ConfirmModal
        open={Boolean(memberToRemove)}
        title={`Remove ${memberToRemove?.role ?? 'member'}?`}
        description={`Remove ${memberToRemove?.email ?? ''} from ${bus?.registration_number ?? 'this bus'}?`}
        confirmLabel="Remove"
        destructive
        busy={removingMember}
        onConfirm={handleRemoveMember}
        onCancel={() => setMemberToRemove(null)}
      />

      <ConfirmModal
        open={deleteModalOpen}
        title={`Delete ${bus?.registration_number ?? 'bus'}?`}
        description="This action cannot be undone and deletes all sheets and history for this bus."
        confirmLabel="Delete permanently"
        destructive
        busy={deletingBus}
        onConfirm={handleDeleteBus}
        onCancel={() => setDeleteModalOpen(false)}
      />
    </div>
  )
}
