import { Link, useParams } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'

export function BusWorkspacePage({
  section,
}: {
  section: 'dashboard' | 'sheets' | 'tax' | 'insurance' | 'tyres' | 'mechanical' | 'reports'
}) {
  const { busId } = useParams<{ busId: string }>()
  const { buses, getBusRole } = useAuth()
  const bus = buses.find((b) => b.id === busId)
  const role = getBusRole(busId)

  const titles: Record<typeof section, { title: string; subtitle: string }> = {
    dashboard: {
      title: 'Bus Dashboard',
      subtitle: 'Monthly balance, upcoming quarterly tax, and insurance expiry alerts.',
    },
    sheets: {
      title: 'Daily Collection Sheets',
      subtitle:
        role === 'manager'
          ? 'Manager scope: create or edit daily sheets for the current calendar month only.'
          : 'Enter daily collection sheets, crew wages, fuel, and custom line items.',
    },
    tax: {
      title: 'Quarterly Tax Records',
      subtitle: 'Kerala quarterly due dates (Feb 14, May 14, Aug 14, Nov 14).',
    },
    insurance: {
      title: 'Insurance Policies',
      subtitle: 'Policy renewal history and 30-day expiry warnings.',
    },
    tyres: {
      title: 'Tyre Asset Records',
      subtitle: 'Per-tyre positions and non-overwriting retread case history.',
    },
    mechanical: {
      title: 'Mechanical & Labor Logs',
      subtitle: 'Mechanical part repairs and non-mechanical labor costs.',
    },
    reports: {
      title: 'Reports & P&L',
      subtitle: 'Per-bus and cross-bus financial breakdowns.',
    },
  }

  const info = titles[section]

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-semibold text-slate-900 tracking-tight">{info.title}</h1>
            {bus && (
              <span className="text-xs font-medium px-2 py-0.5 rounded bg-slate-200 text-slate-800">
                {bus.registration_number}
              </span>
            )}
          </div>
          <p className="text-sm text-slate-500 mt-0.5">{info.subtitle}</p>
        </div>
        <Link
          to="/"
          className="text-xs font-medium text-slate-600 hover:text-slate-900 underline self-start sm:self-auto"
        >
          ← All Buses
        </Link>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg p-6">
        <p className="text-sm text-slate-700">
          Auth, Supabase RLS, and protected routing are active for{' '}
          <span className="font-semibold">{bus?.registration_number ?? busId}</span> ({role} role).
        </p>
        <p className="text-xs text-slate-500 mt-1">
          Full module UI for <span className="font-medium">{info.title}</span> is scheduled next in{' '}
          <code>task.md</code> Phases 2–4.
        </p>
      </div>
    </div>
  )
}
