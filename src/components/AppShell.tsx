import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Link, NavLink, useLocation, useNavigate, useParams } from 'react-router-dom'
import {
  BarChart3,
  Bus as BusIcon,
  ClipboardList,
  Disc,
  FileSpreadsheet,
  LayoutDashboard,
  LogOut,
  Menu,
  ReceiptIndianRupee,
  Settings,
  ShieldCheck,
  ShieldAlert,
  Wrench,
  X,
} from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { supabase } from '../lib/supabase'
import { daysBetween, getTodayIST } from '../lib/format'
import { useRealtimeRefresh } from '../lib/useRealtimeRefresh'

interface NavItem {
  to: string
  label: string
  icon: typeof LayoutDashboard
  ownerOnly?: boolean
}

export function AppShell({ children }: { children: ReactNode }) {
  const { busId } = useParams<{ busId: string }>()
  const { user, buses, isAdmin, getBusRole, signOut } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [taxDueCount, setTaxDueCount] = useState(0)

  const activeBus = buses.find((b) => b.id === busId) ?? null
  const activeRole = getBusRole(busId)
  const hasOwnedBus = buses.some((b) => b.role === 'owner')

  const loadTaxAlert = useCallback(async () => {
    if (!activeBus?.id || activeRole !== 'owner') {
      setTaxDueCount(0)
      return
    }
    const { data } = await supabase
      .from('bus_tax_records')
      .select('due_date')
      .eq('bus_id', activeBus.id)
      .eq('status', 'pending')

    const today = getTodayIST()
    const dueCount = (data ?? []).filter((r) => daysBetween(today, String(r.due_date)) <= 30).length
    setTaxDueCount(dueCount)
  }, [activeBus?.id, activeRole])

  useEffect(() => {
    void loadTaxAlert()
  }, [loadTaxAlert, location.pathname])

  useRealtimeRefresh(
    `nav-tax-${activeBus?.id ?? 'none'}`,
    Boolean(activeBus?.id && activeRole === 'owner'),
    loadTaxAlert
  )

  const busNavItems: NavItem[] = activeBus
    ? [
        { to: `/buses/${activeBus.id}`, label: 'Dashboard', icon: LayoutDashboard, ownerOnly: true },
        { to: `/buses/${activeBus.id}/sheets`, label: 'Sheets', icon: ClipboardList },
        { to: `/buses/${activeBus.id}/tax`, label: 'Tax', icon: ReceiptIndianRupee, ownerOnly: true },
        { to: `/buses/${activeBus.id}/insurance`, label: 'Insurance', icon: ShieldCheck, ownerOnly: true },
        { to: `/buses/${activeBus.id}/tyres`, label: 'Tyres', icon: Disc, ownerOnly: true },
        { to: `/buses/${activeBus.id}/mechanical`, label: 'Mechanical', icon: Wrench, ownerOnly: true },
        { to: `/buses/${activeBus.id}/reports`, label: 'Reports', icon: FileSpreadsheet, ownerOnly: true },
        { to: `/buses/${activeBus.id}/settings`, label: 'Bus & Team', icon: Settings, ownerOnly: true },
      ].filter((item) => !item.ownerOnly || activeRole === 'owner')
    : []

  const handleSignOut = async () => {
    await signOut()
    navigate('/login', { replace: true })
  }

  return (
    <div className="min-h-screen bg-[#eee9df] text-[#252923] flex flex-col lg:flex-row">
      {/* Desktop Left Sidebar (>=1024px) */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r border-[#c9c7b9] bg-[#eee9df]">
        <div className="px-4 py-4 flex items-center justify-between border-b border-[#c9c7b9]">
          <Link to="/" className="flex items-center gap-2.5 text-[#252923]">
            <span className="h-8 w-8 bg-[#252923] text-[#eee9df] flex items-center justify-center shrink-0">
              <BusIcon className="h-4 w-4" />
            </span>
            <span className="flex flex-col">
              <span className="font-editorial text-lg leading-none tracking-[0.18em] uppercase text-[#252923]">
                BusBase
              </span>
              <span className="mt-1 flex items-center gap-1.5 text-[8px] font-semibold uppercase tracking-[0.16em] text-[#62655c]">
                <span className="live-dot" aria-hidden="true" />
                Bus Ledger
              </span>
            </span>
          </Link>
          {activeRole && (
            <span className="text-[10px] font-semibold uppercase tracking-[0.12em] px-2 py-0.5 border border-[#c9c7b9] bg-[#e1e2d5] text-[#252923]">
              {activeRole}
            </span>
          )}
        </div>

        {/* Bus Switcher */}
        {buses.length > 0 && (
          <div className="p-3 border-b border-slate-200">
            <label htmlFor="desktop-bus-select" className="block text-[11px] font-medium uppercase tracking-wider text-slate-500 mb-1.5">
              Active Bus
            </label>
            <select
              id="desktop-bus-select"
              value={activeBus?.id ?? ''}
              onChange={(e) => {
                const nextId = e.target.value
                if (!nextId) {
                  navigate('/')
                  return
                }
                const nextBus = buses.find((b) => b.id === nextId)
                navigate(
                  nextBus?.role === 'owner' ? `/buses/${nextId}` : `/buses/${nextId}/sheets`
                )
              }}
              className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-medium text-slate-900 focus:border-slate-900 focus:outline-none"
            >
              <option value="">All Buses ({buses.length})</option>
              {buses.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.registration_number} {b.name ? `— ${b.name}` : ''}
                </option>
              ))}
            </select>
          </div>
        )}

        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          <NavLink
            to="/"
            end
            className={({ isActive }) =>
              `flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                isActive
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
              }`
            }
          >
            <BusIcon className="h-4 w-4 shrink-0" />
            <span>My Buses</span>
          </NavLink>

          {hasOwnedBus && !activeBus && (
            <NavLink
              to="/reports"
              className={({ isActive }) =>
                `flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                }`
              }
            >
              <FileSpreadsheet className="h-4 w-4 shrink-0" />
              <span>All Bus Reports</span>
            </NavLink>
          )}

          {busNavItems.map((item) => {
            const Icon = item.icon
            const hasTaxNotice = item.label === 'Tax' && taxDueCount > 0
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === `/buses/${activeBus?.id}`}
                className={({ isActive }) =>
                  `flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                    {hasTaxNotice && (
                      <span
                        data-testid="tax-due-dot"
                        aria-hidden="true"
                        title={`${taxDueCount} tax quarter due or overdue`}
                        className={`ml-auto h-2 w-2 shrink-0 ${
                          isActive ? 'bg-[#d8c4b1]' : 'bg-[#9a4d32]'
                        }`}
                      />
                    )}
                  </>
                )}
              </NavLink>
            )
          })}

          {isAdmin && (
            <div className="pt-3 mt-3 border-t border-slate-200">
              <NavLink
                to="/admin"
                className={({ isActive }) =>
                  `flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                  }`
                }
              >
                <BarChart3 className="h-4 w-4 shrink-0" />
                <span>Admin Analytics</span>
              </NavLink>
            </div>
          )}
        </nav>

        <div className="p-3 border-t border-slate-200 space-y-2">
          <div className="px-2">
            <p className="text-xs font-medium text-slate-900 truncate">{user?.email}</p>
            <p className="text-[11px] text-slate-500">Signed in</p>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="w-full flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      {/* Mobile Header (<1024px) */}
      <header className="lg:hidden sticky top-0 z-30 h-14 bg-[#eee9df] border-b border-[#c9c7b9] px-4 flex items-center justify-between">
        <Link to="/" className="flex items-center gap-2.5 text-[#252923]">
          <span className="h-7 w-7 bg-[#252923] text-[#eee9df] flex items-center justify-center">
            <BusIcon className="h-4 w-4" />
          </span>
          <span className="font-editorial text-lg tracking-[0.12em] uppercase truncate max-w-[200px]">
            {activeBus ? activeBus.registration_number : 'BusBase'}
          </span>
        </Link>
        <button
          type="button"
          onClick={() => setMobileMenuOpen((v) => !v)}
          aria-label="Toggle navigation menu"
          className="relative p-2 rounded-md text-slate-700 hover:bg-slate-100"
        >
          {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          {taxDueCount > 0 && !mobileMenuOpen && (
            <span
              aria-hidden="true"
              className="absolute top-1.5 right-1.5 h-2 w-2 bg-[#9a4d32]"
            />
          )}
        </button>
      </header>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-40 bg-slate-900/40" onClick={() => setMobileMenuOpen(false)}>
          <div
            className="w-72 max-w-[85vw] h-full bg-white border-r border-slate-200 p-4 flex flex-col justify-between"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-2">
              <div className="pb-3 border-b border-slate-200 flex items-center justify-between">
                <span className="font-semibold text-slate-900">Navigation</span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-1 text-slate-500 hover:text-slate-900"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <NavLink
                to="/"
                end
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
              >
                <BusIcon className="h-4 w-4" />
                <span>My Buses</span>
              </NavLink>
              {hasOwnedBus && !activeBus && (
                <NavLink
                  to="/reports"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
                >
                  <FileSpreadsheet className="h-4 w-4" />
                  <span>All Bus Reports</span>
                </NavLink>
              )}
              {busNavItems.map((item) => {
                const Icon = item.icon
                const hasTaxNotice = item.label === 'Tax' && taxDueCount > 0
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
                  >
                    <Icon className="h-4 w-4" />
                    <span>{item.label}</span>
                    {hasTaxNotice && (
                      <span
                        aria-hidden="true"
                        title={`${taxDueCount} tax quarter due or overdue`}
                        className="ml-auto h-2 w-2 shrink-0 bg-[#9a4d32]"
                      />
                    )}
                  </NavLink>
                )
              })}
              {isAdmin && (
                <NavLink
                  to="/admin"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
                >
                  <ShieldAlert className="h-4 w-4" />
                  <span>Admin Analytics</span>
                </NavLink>
              )}
            </div>

            <div className="pt-3 border-t border-slate-200 space-y-2">
              <p className="px-2 text-xs text-slate-500 truncate">{user?.email}</p>
              <button
                type="button"
                onClick={handleSignOut}
                className="w-full flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50"
              >
                <LogOut className="h-4 w-4" />
                <span>Sign out</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 lg:pl-64 pb-24 lg:pb-8">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 sm:py-4">{children}</div>
      </main>

      {/* Mobile Bottom Nav (<1024px) */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 h-16 bg-[#eee9df] border-t border-[#c9c7b9] flex items-center justify-around px-2">
        <NavLink
          to="/"
          end
          className={({ isActive }) =>
            `flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium px-2 py-1 rounded ${
              isActive ? 'text-slate-900' : 'text-slate-500'
            }`
          }
        >
          <BusIcon className="h-5 w-5" />
          <span>Buses</span>
        </NavLink>
        {activeBus && activeRole === 'owner' && (
          <NavLink
            to={`/buses/${activeBus.id}`}
            end
            className={({ isActive }) =>
              `flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium px-2 py-1 rounded ${
                isActive ? 'text-slate-900' : 'text-slate-500'
              }`
            }
          >
            <LayoutDashboard className="h-5 w-5" />
            <span>Dashboard</span>
          </NavLink>
        )}
        {activeBus && (
          <NavLink
            to={`/buses/${activeBus.id}/sheets`}
            className={({ isActive }) =>
              `flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium px-2 py-1 rounded ${
                isActive ? 'text-slate-900' : 'text-slate-500'
              }`
            }
          >
            <ClipboardList className="h-5 w-5" />
            <span>Sheets</span>
          </NavLink>
        )}
        {activeBus && activeRole === 'owner' && (
          <NavLink
            to={`/buses/${activeBus.id}/reports`}
            className={({ isActive }) =>
              `flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium px-2 py-1 rounded ${
                isActive ? 'text-slate-900' : 'text-slate-500'
              }`
            }
          >
            <FileSpreadsheet className="h-5 w-5" />
            <span>Reports</span>
          </NavLink>
        )}
      </nav>
    </div>
  )
}
