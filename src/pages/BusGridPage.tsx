import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight,
  Bus as BusIcon,
  CalendarClock,
  Plus,
  Settings,
  ShieldAlert,
} from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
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

export function BusGridPage() {
  const { buses, membershipsLoading, refreshMemberships } = useAuth()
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

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 border-b border-[#c9c7b9] pb-4">
        <div>
          <p className="eyebrow mb-1">Bus Directory</p>
          <h1 className="font-editorial text-3xl text-[#252923] tracking-tight">My Buses</h1>
          <p className="text-sm text-[#62655c] mt-1">
            Select a bus to open its workspace, or register a new bus.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreate((v) => !v)}
          className="inline-flex items-center justify-center gap-2 bg-[#252923] px-4 py-2.5 text-xs font-medium uppercase tracking-[0.08em] text-[#eee9df] hover:bg-[#414c38] transition-colors cursor-pointer self-start sm:self-auto"
        >
          <Plus className="h-4 w-4" />
          <span>Add Bus</span>
        </button>
      </div>

      {summaryError && <WarningBanner tone="error">{summaryError}</WarningBanner>}

      {showCreate && (
        <form
          onSubmit={handleCreateBus}
          className="bg-white border border-slate-200 rounded-lg p-5 space-y-4"
        >
          <h2 className="text-sm font-semibold text-slate-900">Register New Bus</h2>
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
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm uppercase focus:border-slate-900 focus:outline-none"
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
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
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
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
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
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-slate-900 focus:outline-none"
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
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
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
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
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
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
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
                className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-sm focus:border-slate-900 focus:outline-none"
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
              className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-md bg-slate-900 px-4 py-1.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Saving…' : 'Save Bus'}
            </button>
          </div>
        </form>
      )}

      {membershipsLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-36 rounded-lg bg-white border border-slate-200 animate-pulse" />
          ))}
        </div>
      ) : buses.length === 0 ? (
        <EmptyState
          icon={<BusIcon className="h-8 w-8" />}
          title="No buses linked yet"
          description="Add your first bus as an owner, or ask an existing bus owner to attach your registered email as a co-owner or manager."
          action={
            <button
              type="button"
              onClick={() => setShowCreate(true)}
              className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 cursor-pointer"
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
                className="bg-[#f7f4ec] border border-[#c9c7b9] p-5 hover:border-[#252923] transition-colors flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <Link to={targetPath} className="min-w-0 flex-1">
                      <p className="font-editorial text-xl text-[#252923] tracking-tight truncate">
                        {bus.registration_number}
                      </p>
                      {bus.name && <p className="text-sm text-[#3d4139] mt-0.5 truncate">{bus.name}</p>}
                      {(bus.route || bus.registration_year) && (
                        <p className="text-xs text-[#62655c] mt-0.5 truncate">
                          {[bus.route, bus.registration_year ? `Reg. ${bus.registration_year}` : null]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      )}
                    </Link>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-[10px] font-semibold uppercase tracking-[0.12em] px-2 py-0.5 border border-[#c9c7b9] bg-[#e1e2d5] text-[#252923]">
                        {bus.role}
                      </span>
                      {bus.role === 'owner' && (
                        <Link
                          to={`/buses/${bus.id}/settings`}
                          aria-label={`Settings for ${bus.registration_number}`}
                          className="p-1 text-[#62655c] hover:text-[#252923] hover:bg-[#e1e2d5]"
                        >
                          <Settings className="h-4 w-4" />
                        </Link>
                      )}
                    </div>
                  </div>

                  {bus.role === 'owner' && summary && (
                    <div className="bg-[#d8dccb] border border-[#b5bfa3] px-3.5 py-2.5 flex items-center justify-between">
                      <div>
                        <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#48513f]">
                          This Month Balance
                        </p>
                        <p
                          className={`font-editorial text-lg tabular-nums ${
                            summary.monthBalance < 0 ? 'text-[#9a4d32]' : 'text-[#252923]'
                          }`}
                        >
                          {formatINR(summary.monthBalance)}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#48513f]">
                          Sheets
                        </p>
                        <p className="font-editorial text-lg tabular-nums text-[#252923]">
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
                            className={`flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1.5 border ${
                              summary.insuranceAlert.expired
                                ? 'bg-[#f3dfd8] border-[#d4a392] text-[#823c23]'
                                : 'bg-[#efe2d4] border-[#c4a78c] text-[#87472e]'
                            }`}
                          >
                            <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                            <span>{summary.insuranceAlert.label}</span>
                          </div>
                        )}
                        {brakeDiff !== null && brakeDiff <= 30 && (
                          <div
                            className={`flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1.5 border ${
                              brakeDiff < 0
                                ? 'bg-[#f3dfd8] border-[#d4a392] text-[#823c23]'
                                : 'bg-[#efe2d4] border-[#c4a78c] text-[#87472e]'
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
                  className="flex items-center justify-between text-xs font-medium text-slate-700 pt-3 border-t border-slate-100 hover:text-slate-900"
                >
                  <span>
                    {bus.role === 'owner' ? 'Open workspace' : 'Open current-month sheets'}
                  </span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
