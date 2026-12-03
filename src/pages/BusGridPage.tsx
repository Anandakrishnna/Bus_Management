import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Bus as BusIcon, Plus } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { supabase } from '../lib/supabase'

export function BusGridPage() {
  const { buses, membershipsLoading, refreshMemberships } = useAuth()
  const [showCreate, setShowCreate] = useState(false)
  const [regNo, setRegNo] = useState('')
  const [name, setName] = useState('')
  const [route, setRoute] = useState('')
  const [saving, setSaving] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const handleCreateBus = async (e: FormEvent) => {
    e.preventDefault()
    setErrorMsg(null)
    setSaving(true)
    try {
      const { error } = await supabase.rpc('create_bus_with_owner', {
        p_registration_number: regNo,
        p_name: name || null,
        p_route: route || null,
      })
      if (error) {
        setErrorMsg(error.message)
        return
      }
      setRegNo('')
      setName('')
      setRoute('')
      setShowCreate(false)
      await refreshMemberships()
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 tracking-tight">My Buses</h1>
          <p className="text-sm text-slate-500">
            Select a bus to open its workspace, or add a new bus.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreate((v) => !v)}
          className="inline-flex items-center justify-center gap-2 rounded-md bg-slate-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-slate-800 cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          <span>Add Bus</span>
        </button>
      </div>

      {showCreate && (
        <form
          onSubmit={handleCreateBus}
          className="bg-white border border-slate-200 rounded-lg p-5 space-y-4"
        >
          <h2 className="text-sm font-semibold text-slate-900">Register New Bus</h2>
          {errorMsg && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {errorMsg}
            </div>
          )}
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
                Route (optional)
              </label>
              <input
                id="bus-route"
                type="text"
                value={route}
                onChange={(e) => setRoute(e.target.value)}
                placeholder="e.g. Kochi – Thrissur"
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
              />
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
            <div key={n} className="h-32 rounded-lg bg-white border border-slate-200 animate-pulse" />
          ))}
        </div>
      ) : buses.length === 0 ? (
        <div className="bg-white border border-dashed border-slate-300 rounded-lg p-10 text-center">
          <BusIcon className="h-8 w-8 text-slate-400 mx-auto mb-3" />
          <h2 className="text-sm font-semibold text-slate-900">No buses linked yet</h2>
          <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
            Add your first bus as an owner, or ask an existing bus owner to attach your email as a
            co-owner or manager.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {buses.map((bus) => {
            const targetPath =
              bus.role === 'owner' ? `/buses/${bus.id}` : `/buses/${bus.id}/sheets`
            return (
              <Link
                key={bus.id}
                to={targetPath}
                className="group bg-white border border-slate-200 rounded-lg p-5 hover:border-slate-400 transition-colors flex flex-col justify-between gap-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-base font-semibold text-slate-900 tracking-tight">
                      {bus.registration_number}
                    </p>
                    {bus.name && <p className="text-sm text-slate-700 mt-0.5">{bus.name}</p>}
                    {bus.route && <p className="text-xs text-slate-500 mt-0.5">{bus.route}</p>}
                  </div>
                  <span className="text-[11px] font-medium uppercase tracking-wider px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                    {bus.role}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs font-medium text-slate-600 pt-3 border-t border-slate-100 group-hover:text-slate-900">
                  <span>
                    {bus.role === 'owner' ? 'Open workspace' : 'Open current-month sheets'}
                  </span>
                  <ArrowRight className="h-4 w-4" />
                </div>
              </Link>
            )
          })}
        </div>
      )}
    </div>
  )
}
