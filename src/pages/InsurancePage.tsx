import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { useParams } from 'react-router-dom'
import { Plus, ShieldCheck, Trash2 } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { supabase } from '../lib/supabase'
import type { BusInsurance } from '../types/database'
import { formatDisplayDate, formatINR, getTodayIST } from '../lib/format'
import {
  classifyInsuranceStatus,
  getCurrentInsurancePolicy,
} from '../lib/businessModules'
import { ConfirmModal, EmptyState, StatCard, WarningBanner } from '../components/ui'

export function InsurancePage() {
  const { busId } = useParams<{ busId: string }>()
  const { buses } = useAuth()
  const bus = buses.find((b) => b.id === busId)
  const todayIST = getTodayIST()

  const [policies, setPolicies] = useState<BusInsurance[]>([])
  const [loading, setLoading] = useState(true)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [toastMsg, setToastMsg] = useState<string | null>(null)

  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [policyNumber, setPolicyNumber] = useState('')
  const [provider, setProvider] = useState('')
  const [startDate, setStartDate] = useState('')
  const [expiryDate, setExpiryDate] = useState('')
  const [premiumAmount, setPremiumAmount] = useState('')
  const [saving, setSaving] = useState(false)

  const [policyToDelete, setPolicyToDelete] = useState<BusInsurance | null>(null)
  const [deleting, setDeleting] = useState(false)

  const loadPolicies = useCallback(async () => {
    if (!busId) return
    setLoading(true)
    setErrorMsg(null)
    try {
      const { data, error } = await supabase
        .from('bus_insurance')
        .select('*')
        .eq('bus_id', busId)
        .order('expiry_date', { ascending: false })

      if (error) {
        setErrorMsg(error.message)
        return
      }
      setPolicies((data ?? []) as BusInsurance[])
    } finally {
      setLoading(false)
    }
  }, [busId])

  useEffect(() => {
    void loadPolicies()
  }, [loadPolicies])

  const currentPolicy = useMemo(() => getCurrentInsurancePolicy(policies), [policies])
  const currentStatus = useMemo(
    () => (currentPolicy ? classifyInsuranceStatus(currentPolicy.expiry_date, todayIST) : null),
    [currentPolicy, todayIST]
  )

  const openAdd = () => {
    setEditingId(null)
    setPolicyNumber('')
    setProvider('')
    setStartDate('')
    setExpiryDate('')
    setPremiumAmount('')
    setShowForm(true)
    setErrorMsg(null)
  }

  const openEdit = (p: BusInsurance) => {
    setEditingId(p.id)
    setPolicyNumber(p.policy_number ?? '')
    setProvider(p.provider ?? '')
    setStartDate(p.start_date ?? '')
    setExpiryDate(p.expiry_date)
    setPremiumAmount(p.premium_amount != null ? String(p.premium_amount) : '')
    setShowForm(true)
    setErrorMsg(null)
  }

  const handleSave = async (e: FormEvent) => {
    e.preventDefault()
    if (!busId || !expiryDate) return
    setErrorMsg(null)
    setToastMsg(null)
    setSaving(true)

    const parsedPremium =
      premiumAmount.trim() === '' ? null : Number.parseFloat(premiumAmount)

    try {
      const payload = {
        bus_id: busId,
        policy_number: policyNumber.trim() || null,
        provider: provider.trim() || null,
        start_date: startDate || null,
        expiry_date: expiryDate,
        premium_amount: Number.isFinite(parsedPremium) ? parsedPremium : null,
      }

      if (editingId) {
        const { error } = await supabase
          .from('bus_insurance')
          .update(payload)
          .eq('id', editingId)
        if (error) {
          setErrorMsg(error.message)
          return
        }
        setToastMsg('Insurance policy updated.')
      } else {
        const { error } = await supabase.from('bus_insurance').insert(payload)
        if (error) {
          setErrorMsg(error.message)
          return
        }
        setToastMsg('Insurance policy added.')
      }

      setShowForm(false)
      setEditingId(null)
      await loadPolicies()
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!policyToDelete) return
    setDeleting(true)
    try {
      const { error } = await supabase
        .from('bus_insurance')
        .delete()
        .eq('id', policyToDelete.id)
      if (error) {
        setErrorMsg(error.message)
      } else {
        setPolicyToDelete(null)
        setToastMsg('Insurance policy removed.')
        await loadPolicies()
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
            <h1 className="text-xl font-semibold text-slate-900 tracking-tight">Insurance</h1>
            {bus && (
              <span className="text-xs font-medium px-2 py-0.5 rounded bg-slate-200 text-slate-800">
                {bus.registration_number}
              </span>
            )}
          </div>
          <p className="text-sm text-slate-500 mt-0.5">
            Track policy renewal history and get 30-day expiry warnings.
          </p>
        </div>

        <button
          type="button"
          onClick={openAdd}
          className="inline-flex items-center justify-center gap-1.5 rounded-md bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          <span>Add Policy</span>
        </button>
      </div>

      {toastMsg && <WarningBanner tone="success">{toastMsg}</WarningBanner>}
      {errorMsg && <WarningBanner tone="error">{errorMsg}</WarningBanner>}

      {currentPolicy && currentStatus && currentStatus.status !== 'active' && (
        <WarningBanner tone={currentStatus.status === 'expired' ? 'error' : 'warning'}>
          {currentStatus.status === 'expired'
            ? `Current policy expired on ${formatDisplayDate(currentPolicy.expiry_date)}.`
            : currentStatus.daysRemaining === 0
              ? 'Current policy expires today.'
              : `Current policy expires in ${currentStatus.daysRemaining} days (${formatDisplayDate(currentPolicy.expiry_date)}).`}
        </WarningBanner>
      )}

      {currentPolicy && currentStatus && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <StatCard
            label="Current Expiry"
            value={formatDisplayDate(currentPolicy.expiry_date)}
            tone={
              currentStatus.status === 'expired'
                ? 'negative'
                : currentStatus.status === 'expiring_soon'
                  ? 'warning'
                  : 'positive'
            }
          />
          <StatCard
            label="Status"
            value={
              currentStatus.status === 'expired'
                ? 'Expired'
                : currentStatus.status === 'expiring_soon'
                  ? `Expiring (${currentStatus.daysRemaining}d)`
                  : 'Active'
            }
            tone={
              currentStatus.status === 'expired'
                ? 'negative'
                : currentStatus.status === 'expiring_soon'
                  ? 'warning'
                  : 'positive'
            }
          />
          <StatCard
            label="Latest Premium"
            value={
              currentPolicy.premium_amount != null
                ? formatINR(Number(currentPolicy.premium_amount))
                : '—'
            }
          />
          <StatCard label="Policies Logged" value={policies.length} />
        </div>
      )}

      {showForm && (
        <form
          onSubmit={handleSave}
          className="bg-white border border-slate-300 rounded-lg p-5 space-y-4"
        >
          <h2 className="text-sm font-semibold text-slate-900">
            {editingId ? 'Edit Insurance Policy' : 'Add Insurance Policy'}
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div>
              <label htmlFor="ins-number" className="block text-xs font-medium text-slate-700 mb-1">
                Policy Number
              </label>
              <input
                id="ins-number"
                type="text"
                value={policyNumber}
                onChange={(e) => setPolicyNumber(e.target.value)}
                placeholder="e.g. POL-2026-8812"
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="ins-provider" className="block text-xs font-medium text-slate-700 mb-1">
                Provider (optional)
              </label>
              <input
                id="ins-provider"
                type="text"
                value={provider}
                onChange={(e) => setProvider(e.target.value)}
                placeholder="e.g. New India Assurance"
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="ins-premium" className="block text-xs font-medium text-slate-700 mb-1">
                Premium (₹, optional)
              </label>
              <input
                id="ins-premium"
                type="number"
                step="0.01"
                inputMode="decimal"
                value={premiumAmount}
                onChange={(e) => setPremiumAmount(e.target.value)}
                onWheel={(e) => e.currentTarget.blur()}
                placeholder="0"
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-right text-sm tabular-nums focus:border-slate-900 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="ins-start" className="block text-xs font-medium text-slate-700 mb-1">
                Start Date (optional)
              </label>
              <input
                id="ins-start"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="ins-expiry" className="block text-xs font-medium text-slate-700 mb-1">
                Expiry Date *
              </label>
              <input
                id="ins-expiry"
                type="date"
                required
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-md bg-slate-900 px-4 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Saving…' : 'Save Policy'}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="space-y-2">
          {[1, 2].map((n) => (
            <div key={n} className="h-16 rounded-lg bg-white border border-slate-200 animate-pulse" />
          ))}
        </div>
      ) : policies.length === 0 ? (
        <EmptyState
          icon={<ShieldCheck className="h-8 w-8" />}
          title="No insurance policies recorded"
          description="Add the current insurance policy so expiry warnings appear automatically 30 days ahead."
          action={
            <button
              type="button"
              onClick={openAdd}
              className="rounded-md bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 cursor-pointer"
            >
              Add First Policy
            </button>
          }
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-4">Policy / Provider</th>
                  <th className="py-3 px-4">Start Date</th>
                  <th className="py-3 px-4">Expiry Date</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Premium</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {policies.map((p) => {
                  const isCurrent = currentPolicy?.id === p.id
                  const { status, daysRemaining } = classifyInsuranceStatus(
                    p.expiry_date,
                    todayIST
                  )
                  return (
                    <tr key={p.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-slate-900">
                            {p.policy_number || 'Policy'}
                          </span>
                          {isCurrent && (
                            <span className="text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded bg-slate-900 text-white">
                              Current
                            </span>
                          )}
                        </div>
                        {p.provider && (
                          <p className="text-xs text-slate-500">{p.provider}</p>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                        {p.start_date ? formatDisplayDate(p.start_date) : '—'}
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-900 whitespace-nowrap">
                        {formatDisplayDate(p.expiry_date)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {status === 'expired' && (
                          <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-red-50 text-red-700">
                            Expired
                          </span>
                        )}
                        {status === 'expiring_soon' && (
                          <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-amber-50 text-amber-800">
                            {daysRemaining === 0
                              ? 'Expires today'
                              : `Expiring in ${daysRemaining}d`}
                          </span>
                        )}
                        {status === 'active' && (
                          <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-emerald-50 text-emerald-700">
                            Active
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums text-slate-900">
                        {p.premium_amount != null
                          ? formatINR(Number(p.premium_amount))
                          : '—'}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => openEdit(p)}
                            className="text-xs font-medium text-slate-700 hover:text-slate-900 underline cursor-pointer"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => setPolicyToDelete(p)}
                            aria-label={`Delete policy ${p.policy_number ?? p.expiry_date}`}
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

      <ConfirmModal
        open={Boolean(policyToDelete)}
        title="Delete insurance policy?"
        description={`Remove policy ${policyToDelete?.policy_number || formatDisplayDate(policyToDelete?.expiry_date ?? '')} from history?`}
        confirmLabel="Delete"
        destructive
        busy={deleting}
        onConfirm={handleDelete}
        onCancel={() => setPolicyToDelete(null)}
      />
    </div>
  )
}
