import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight,
  Bus as BusIcon,
  CalendarClock,
  FileSpreadsheet,
  Plus,
  Settings,
  ShieldAlert,
} from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { logAppError } from '../lib/errorLogger'
import { supabase } from '../lib/supabase'
import {
  daysBetween,
  formatDisplayDate,
  formatINR,
  getCurrentMonthIST,
  getMonthDateBounds,
  getTodayIST,
} from '../lib/format'
import { EmptyState, WarningBanner } from '../components/ui'

interface BusCardSummary {
  monthBalance: number
  sheetsCount: number
  insuranceAlert: { label: string; expired: boolean } | null
}

function getGreeting(): string {
  const hour = new Date().getHours()
  if (hour < 12) return 'Good morning'
  if (hour < 17) return 'Good afternoon'
  return 'Good evening'
}

export function BusGridPage() {
  const { user, buses, membershipsLoading, refreshMemberships } = useAuth()
  const currentYearIST = Number(getTodayIST().slice(0, 4))
  const [showCreate, setShowCreate] = useState(false)
  const [regNo, setRegNo] = useState('')
  const [name, setName] = useState('')
  const [route, setRoute] = useState('')
  const [regYear, setRegYear] = useState('')
  const [brakeDate, setBrakeDate] = useState('')
  const [insStartDate, setInsStartDate] = useState('')
  const [insEndDate, setInsEndDate] = useState('')
  const [lastTaxPaidDueDate, setLastTaxPaidDueDate] = useState('')
  const [saving, setSaving] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [summaryError, setSummaryError] = useState<string | null>(null)
  const [summaries, setSummaries] = useState<Record<string, BusCardSummary>>({})

  const displayName =
    (user?.user_metadata?.full_name as string | undefined)?.trim() ||
    user?.email?.split('@')[0] ||
    'Operator'

  useEffect(() => {
    let cancelled = false
    const ownerBusIds = buses.filter((b) => b.role === 'owner').map((b) => b.id)

    if (ownerBusIds.length === 0) {
      setSummaries({})
      return
    }

    async function loadSummaries() {
      const today = getTodayIST()
      const currentMonth = getCurrentMonthIST()
      const { start, end } = getMonthDateBounds(currentMonth)

      const [sheetsRes, insRes] = await Promise.all([
        supabase
          .from('daily_sheets_computed')
          .select('bus_id, balance')
          .in('bus_id', ownerBusIds)
          .gte('sheet_date', start)
          .lte('sheet_date', end),
        supabase
          .from('bus_insurance')
          .select('bus_id, expiry_date')
          .in('bus_id', ownerBusIds)
          .order('expiry_date', { ascending: false }),
      ])

      if (cancelled) return

      const firstErr = sheetsRes.error || insRes.error
      if (firstErr) {
        setSummaryError(firstErr.message)
      } else {
        setSummaryError(null)
      }

      const next: Record<string, BusCardSummary> = {}
      for (const busId of ownerBusIds) {
        next[busId] = {
          monthBalance: 0,
          sheetsCount: 0,
          insuranceAlert: null,
        }
      }

      for (const row of sheetsRes.data ?? []) {
        const entry = next[row.bus_id as string]
        if (entry) {
          entry.monthBalance += Number(row.balance) || 0
          entry.sheetsCount += 1
        }
      }

      // Latest insurance policy per bus (sorted desc)
      const seenIns = new Set<string>()
      for (const row of insRes.data ?? []) {
        const busId = row.bus_id as string
        if (seenIns.has(busId)) continue
        seenIns.add(busId)
        const diff = daysBetween(today, String(row.expiry_date))
        if (diff <= 30) {
          next[busId].insuranceAlert = {
            expired: diff < 0,
            label:
              diff < 0
                ? `Insurance expired (${formatDisplayDate(String(row.expiry_date))})`
                : diff === 0
                  ? 'Insurance expires today'
                  : `Insurance expires in ${diff}d`,
          }
        }
      }

      setSummaries(next)
    }

    void loadSummaries()
    return () => {
      cancelled = true
    }
  }, [buses])

  const handleCreateBus = async (e: FormEvent) => {
    e.preventDefault()
    setErrorMsg(null)

    const parsedYear = Number.parseInt(regYear, 10)
    if (!Number.isFinite(parsedYear) || parsedYear < 1980 || parsedYear > currentYearIST + 1) {
      setErrorMsg(`Enter a valid vehicle registration year (1980–${currentYearIST + 1}).`)
      return
    }
    if (!brakeDate) {
      setErrorMsg('Break / Brake date is required.')
      return
    }
    if (!insStartDate || !insEndDate) {
      setErrorMsg('Insurance start and end dates are required.')
      return
    }
    if (insEndDate < insStartDate) {
      setErrorMsg('Insurance end date must be on or after the start date.')
      return
    }
    if (!lastTaxPaidDueDate) {
      setErrorMsg('Select the last tax paid quarter.')
      return
    }

    setSaving(true)
    try {
      const { error } = await supabase.rpc('create_bus_with_owner', {
        p_registration_number: regNo,
        p_name: name || null,
        p_route: route || null,
        p_registration_year: parsedYear,
        p_brake_date: brakeDate,
        p_insurance_start_date: insStartDate,
        p_insurance_expiry_date: insEndDate,
        p_last_tax_paid_due_date: lastTaxPaidDueDate,
      })
      if (error) {
        setErrorMsg(error.message)
        void logAppError({
          module: 'Bus Registration',
          errorMessage: error.message,
          submittedInput: {
            registrationNumber: regNo,
            name,
            route,
            registrationYear: parsedYear,
            brakeDate,
            insStartDate,
            insEndDate,
            lastTaxPaidDueDate,
          },
        })
        return
      }
      setRegNo('')
      setName('')
      setRoute('')
      setRegYear('')
      setBrakeDate('')
      setInsStartDate('')
      setInsEndDate('')
      setLastTaxPaidDueDate('')
      setShowCreate(false)
      await refreshMemberships()
    } finally {
      setSaving(false)
    }
  }

  const hasOwnedBus = buses.some((b) => b.role === 'owner')

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <p className="eyebrow mb-0.5">Fleet Directory · My Buses</p>
          <h1 className="text-2xl sm:text-[26px] font-bold text-[#0d2621] tracking-tight">
            {getGreeting()}, {displayName}
          </h1>
          <p className="text-xs text-[#60746d] mt-0.5">
            Select a bus to open its workspace, or register a new bus to your fleet.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          {hasOwnedBus && (
            <Link
              to="/reports"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#cbd6d1] bg-white px-3.5 py-2 text-xs font-medium text-[#0d2621] hover:bg-[#ebf1ee] transition-colors"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              <span>Total Report</span>
            </Link>
          )}
          <button
            type="button"
            onClick={() => setShowCreate((v) => !v)}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0d2621] px-4 py-2 text-xs font-semibold text-white hover:bg-[#163830] shadow-xs transition-colors cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>Add Bus</span>
          </button>
        </div>
      </div>

      {summaryError && <WarningBanner tone="error">{summaryError}</WarningBanner>}

      {showCreate && (
        <form
          onSubmit={handleCreateBus}
          className="bg-white border border-[#e2e9e6] rounded-xl shadow-xs p-5 space-y-4"
        >
          <h2 className="text-sm font-bold text-[#0d2621]">Register New Bus</h2>
          {errorMsg && <WarningBanner tone="error">{errorMsg}</WarningBanner>}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="bus-reg" className="block text-xs font-medium text-slate-700 mb-1">
                Registration No *
              </label>
              <input
                id="bus-reg"
                type="text"
                required
                value={regNo}
                onChange={(e) => setRegNo(e.target.value)}
                placeholder="KL 07 AB 1234"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase focus:border-slate-900 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="bus-name" className="block text-xs font-medium text-slate-700 mb-1">
                Bus Name (optional)
              </label>
              <input
                id="bus-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Sreedevi Travels"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="bus-route" className="block text-xs font-medium text-slate-700 mb-1">
                Route *
              </label>
              <input
                id="bus-route"
                type="text"
                required
                value={route}
                onChange={(e) => setRoute(e.target.value)}
                placeholder="e.g. Kochi – Thrissur"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pt-2 border-t border-slate-200">
            <div>
              <label htmlFor="bus-reg-year" className="block text-xs font-medium text-slate-700 mb-1">
                Vehicle Reg. Year *
              </label>
              <input
                id="bus-reg-year"
                type="number"
                required
                min={1980}
                max={currentYearIST + 1}
                value={regYear}
                onChange={(e) => setRegYear(e.target.value)}
                placeholder="e.g. 2019"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-slate-900 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="bus-brake-date" className="block text-xs font-medium text-slate-700 mb-1">
                Break Date (Annual) *
              </label>
              <input
                id="bus-brake-date"
                type="date"
                required
                value={brakeDate}
                onChange={(e) => setBrakeDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="bus-ins-start" className="block text-xs font-medium text-slate-700 mb-1">
                Insurance Start Date *
              </label>
              <input
                id="bus-ins-start"
                type="date"
                required
                value={insStartDate}
                onChange={(e) => setInsStartDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="bus-ins-end" className="block text-xs font-medium text-slate-700 mb-1">
                Insurance End Date *
              </label>
              <input
                id="bus-ins-end"
                type="date"
                required
                min={insStartDate || undefined}
                value={insEndDate}
                onChange={(e) => setInsEndDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="bus-last-tax" className="block text-xs font-medium text-slate-700 mb-1">
                Last Tax Paid Quarter *
              </label>
              <select
                id="bus-last-tax"
                required
                value={lastTaxPaidDueDate}
                onChange={(e) => setLastTaxPaidDueDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm focus:border-slate-900 focus:outline-none"
              >
                <option value="">Select quarter...</option>
                <option value={`${currentYearIST - 1}-11-14`}>
                  None this year (Q4 {currentYearIST - 1})
                </option>
                <option value={`${currentYearIST}-02-14`}>
                  Q1 — 14 Feb {currentYearIST}
                </option>
                <option value={`${currentYearIST}-05-14`}>
                  Q2 — 14 May {currentYearIST}
                </option>
                <option value={`${currentYearIST}-08-14`}>
                  Q3 — 14 Aug {currentYearIST}
                </option>
                <option value={`${currentYearIST}-11-14`}>
                  Q4 — 14 Nov {currentYearIST}
                </option>
              </select>
            </div>
          </div>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-slate-900 px-4 py-1.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Saving…' : 'Save Bus'}
            </button>
          </div>
        </form>
      )}

      {membershipsLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-44 rounded-xl bg-white border border-[#e2e9e6] animate-pulse" />
          ))}
        </div>
      ) : buses.length === 0 ? (
        <EmptyState
          icon={<BusIcon className="h-6 w-6" />}
          title="No buses linked yet"
          description="Add your first bus as an owner, or ask an existing bus owner to attach your registered email as a co-owner or manager."
          action={
            <button
              type="button"
              onClick={() => setShowCreate(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0d2621] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#163830] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add your first bus</span>
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {buses.map((bus) => {
            const targetPath =
              bus.role === 'owner' ? `/buses/${bus.id}` : `/buses/${bus.id}/sheets`
            const summary = summaries[bus.id]
            const brakeDiff = bus.brake_date
              ? daysBetween(getTodayIST(), bus.brake_date)
              : null

            return (
              <div
                key={bus.id}
                className="bg-white border border-[#e2e9e6] rounded-xl p-5 hover:border-[#0d2621] hover:shadow-sm transition-all flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <Link to={targetPath} className="min-w-0 flex-1">
                      <p className="text-lg font-bold text-[#0d2621] tracking-tight truncate">
                        {bus.registration_number}
                      </p>
                      {bus.name && <p className="text-sm font-medium text-[#29423a] mt-0.5 truncate">{bus.name}</p>}
                      {(bus.route || bus.registration_year) && (
                        <p className="text-xs text-[#60746d] mt-0.5 truncate">
                          {[bus.route, bus.registration_year ? `Reg. ${bus.registration_year}` : null]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      )}
                    </Link>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-[10px] font-semibold uppercase tracking-[0.08em] px-2.5 py-0.5 rounded-full border border-[#e2e9e6] bg-[#ebf1ee] text-[#0d2621]">
                        {bus.role}
                      </span>
                      {bus.role === 'owner' && (
                        <Link
                          to={`/buses/${bus.id}/settings`}
                          aria-label={`Settings for ${bus.registration_number}`}
                          className="p-1.5 rounded-lg text-[#60746d] hover:text-[#0d2621] hover:bg-[#ebf1ee]"
                        >
                          <Settings className="h-4 w-4" />
                        </Link>
                      )}
                    </div>
                  </div>

                  {bus.role === 'owner' && summary && (
                    <div className="bg-[#f4f7f6] border border-[#e2e9e6] rounded-lg px-3.5 py-2.5 flex items-center justify-between">
                      <div>
                        <p className="text-[10px] font-semibold uppercase tracking-[0.06em] text-[#60746d]">
                          This Month Balance
                        </p>
                        <p
                          className={`text-lg font-bold tabular-nums ${
                            summary.monthBalance < 0 ? 'text-[#b91c1c]' : 'text-[#047857]'
                          }`}
                        >
                          {formatINR(summary.monthBalance)}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-[10px] font-semibold uppercase tracking-[0.06em] text-[#60746d]">
                          Sheets
                        </p>
                        <p className="text-lg font-bold tabular-nums text-[#0d2621]">
                          {summary.sheetsCount}
                        </p>
                      </div>
                    </div>
                  )}

                  {bus.role === 'owner' &&
                    (summary?.insuranceAlert || (brakeDiff !== null && brakeDiff <= 30)) && (
                      <div className="space-y-1.5">
                        {summary?.insuranceAlert && (
                          <div
                            className={`flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1.5 rounded-lg border ${
                              summary.insuranceAlert.expired
                                ? 'bg-[#fef2f2] border-[#fecaca] text-[#b91c1c]'
                                : 'bg-[#fef9e7] border-[#f5da88] text-[#9f6d0d]'
                            }`}
                          >
                            <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                            <span>{summary.insuranceAlert.label}</span>
                          </div>
                        )}
                        {brakeDiff !== null && brakeDiff <= 30 && (
                          <div
                            className={`flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1.5 rounded-lg border ${
                              brakeDiff < 0
                                ? 'bg-[#fef2f2] border-[#fecaca] text-[#b91c1c]'
                                : 'bg-[#fef9e7] border-[#f5da88] text-[#9f6d0d]'
                            }`}
                          >
                            <CalendarClock className="h-3.5 w-3.5 shrink-0" />
                            <span>
                              {brakeDiff < 0
                                ? `Break date overdue (${formatDisplayDate(bus.brake_date!)})`
                                : brakeDiff === 0
                                  ? 'Break date due today'
                                  : `Break date in ${brakeDiff}d`}
                            </span>
                          </div>
                        )}
                      </div>
                    )}
                </div>

                <Link
                  to={targetPath}
                  className="group flex items-center justify-between w-full rounded-lg bg-[#0d2621] px-3.5 py-2.5 text-xs font-semibold text-white shadow-xs hover:bg-[#163830] active:scale-[0.99] transition-all"
                >
                  <span>
                    {bus.role === 'owner' ? 'Open workspace' : 'Open current-month sheets'}
                  </span>
                  <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                </Link>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
