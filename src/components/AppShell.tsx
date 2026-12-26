import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Link, NavLink, useLocation, useNavigate, useParams } from 'react-router-dom'
import {
  BarChart3,
  Bus as BusIcon,
  CalendarClock,
  ClipboardList,
  Disc,
  FileSpreadsheet,
  LayoutDashboard,
  LogOut,
  Menu,
  ReceiptIndianRupee,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Wrench,
  X,
} from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { supabase } from '../lib/supabase'
import { daysBetween, getTodayIST } from '../lib/format'
import { useRealtimeRefresh } from '../lib/useRealtimeRefresh'
import { BrandMark } from './BrandLogo'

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

  const displayName =
    (user?.user_metadata?.full_name as string | undefined)?.trim() ||
    user?.email?.split('@')[0] ||
    'Operator'
  const avatarInitial = displayName.charAt(0).toUpperCase() || 'B'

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
        { to: `/buses/${activeBus.id}/break`, label: 'Break', icon: CalendarClock, ownerOnly: true },
        { to: `/buses/${activeBus.id}/settings`, label: 'Bus & Team', icon: Settings, ownerOnly: true },
      ].filter((item) => !item.ownerOnly || activeRole === 'owner')
    : []

  const handleSignOut = async () => {
    await signOut()
    navigate('/login', { replace: true })
  }

  const sidebarNavClass = (isActive: boolean) =>
    `flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium transition-colors ${
      isActive
        ? 'bg-[#1b463c] text-[#f5cb57] shadow-[inset_3px_0_0_#dfb032]'
        : 'text-[#a8beb8] hover:bg-white/5 hover:text-white'
    }`

  return (
    <div className="min-h-screen bg-[#f4f7f6] text-[#0d2621] flex flex-col">
      {/* Desktop Left Sidebar (>=1024px) */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-[#0d2621] text-white border-r border-[#183a32] z-30">
        <div className="px-4 py-4 flex items-center justify-between border-b border-white/10">
          <Link to="/" className="flex items-center gap-2.5 text-white">
            <BrandMark variant="gold" className="h-9 w-9 shrink-0" />
            <span className="flex flex-col">
              <span className="text-base font-bold leading-none tracking-tight text-white">
                BusBase
              </span>
              <span className="mt-1 flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-[0.12em] text-[#90aba4]">
                <span className="live-dot" aria-hidden="true" />
                Fleet Operations
              </span>
            </span>
          </Link>
          {activeRole && (
            <span className="text-[10px] font-semibold uppercase tracking-[0.08em] px-2 py-0.5 rounded-full border border-[#2d5a4e] bg-[#163830] text-[#f3ca5a]">
              {activeRole}
            </span>
          )}
        </div>

        {/* Bus Switcher */}
        {buses.length > 0 && (
          <div className="p-3.5 border-b border-white/10">
            <label
              htmlFor="desktop-bus-select"
              className="block text-[10px] font-semibold uppercase tracking-[0.1em] text-[#88a49c] mb-1.5"
            >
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
              className="w-full rounded-lg border border-[#264e44] bg-[#15352d] px-2.5 py-2 text-xs font-medium text-white focus:border-[#dfb032] focus:outline-none cursor-pointer"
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
          <NavLink to="/" end className={({ isActive }) => sidebarNavClass(isActive)}>
            <BusIcon className="h-4 w-4 shrink-0" />
            <span>My Buses</span>
          </NavLink>

          {hasOwnedBus && !activeBus && (
            <NavLink to="/reports" className={({ isActive }) => sidebarNavClass(isActive)}>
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
                className={({ isActive }) => sidebarNavClass(isActive)}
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
                        className={`ml-auto h-2 w-2 rounded-full shrink-0 ${
                          isActive ? 'bg-[#f5cb57]' : 'bg-[#ea580c]'
                        }`}
                      />
                    )}
                  </>
                )}
              </NavLink>
            )
          })}

          {isAdmin && (
            <div className="pt-3 mt-3 border-t border-white/10">
              <NavLink to="/admin" className={({ isActive }) => sidebarNavClass(isActive)}>
                <BarChart3 className="h-4 w-4 shrink-0" />
                <span>Admin Analytics</span>
              </NavLink>
            </div>
          )}
        </nav>

        <div className="p-3 border-t border-white/10 space-y-2">
          <div className="px-2 flex items-center gap-2.5">
            <span className="h-8 w-8 rounded-full bg-[#dfb032] text-[#0d2621] text-xs font-bold flex items-center justify-center shrink-0">
              {avatarInitial}
            </span>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-white truncate">{displayName}</p>
              <p className="text-[11px] text-[#88a49c] truncate">{user?.email}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="w-full flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-[#b8ccc6] hover:bg-white/5 hover:text-white transition-colors cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      {/* Desktop Top Utility Bar */}
      <header className="hidden lg:flex lg:pl-64 sticky top-0 z-20 h-14 bg-white/95 backdrop-blur border-b border-[#e2e9e6] items-center justify-between px-6">
        <div className="flex items-center gap-2.5 text-xs text-[#60746d]">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#ebf1ee] px-2.5 py-1 font-medium text-[#0d2621]">
            <span className="live-dot" aria-hidden="true" />
            <span>{activeBus ? activeBus.registration_number : 'Fleet Overview'}</span>
          </span>
          {activeBus?.route && (
            <span className="text-xs text-[#60746d] truncate max-w-md">{activeBus.route}</span>
          )}
        </div>

        <div className="flex items-center gap-3">
          {activeRole && (
            <span className="rounded-full bg-[#fef9e7] border border-[#f5da88] px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-[#9f6d0d]">
              {activeRole}
            </span>
          )}
          <div className="flex items-center gap-2 pl-2 border-l border-[#e2e9e6]">
            <span className="h-7 w-7 rounded-full bg-[#0d2621] text-[#dfb032] text-xs font-bold flex items-center justify-center">
              {avatarInitial}
            </span>
            <span className="text-xs font-medium text-[#0d2621] max-w-[160px] truncate">
              {displayName}
            </span>
          </div>
        </div>
      </header>

      {/* Mobile Header (<1024px) */}
      <header className="lg:hidden sticky top-0 z-30 h-14 bg-white border-b border-[#e2e9e6] px-4 flex items-center justify-between">
        <Link to="/" className="flex items-center gap-2.5 text-[#0d2621]">
          <BrandMark variant="dark" className="h-8 w-8 shrink-0" />
          <span className="text-base font-bold tracking-tight truncate max-w-[200px]">
            {activeBus ? activeBus.registration_number : 'BusBase'}
          </span>
        </Link>
        <button
          type="button"
          onClick={() => setMobileMenuOpen((v) => !v)}
          aria-label="Toggle navigation menu"
          className="relative p-2 rounded-lg text-[#29423a] hover:bg-[#ebf1ee]"
        >
          {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          {taxDueCount > 0 && !mobileMenuOpen && (
            <span
              aria-hidden="true"
              className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-[#dc2626]"
            />
          )}
        </button>
      </header>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div
          className="lg:hidden fixed inset-0 z-40 bg-[#0d2621]/50 backdrop-blur-[1px]"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            className="w-72 max-w-[85vw] h-full bg-[#0d2621] text-white border-r border-[#183a32] p-4 flex flex-col justify-between"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-2">
              <div className="pb-3 border-b border-white/10 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <BrandMark variant="gold" className="h-7 w-7" />
                  <span className="font-semibold text-white">Navigation</span>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-1 text-[#a8beb8] hover:text-white"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <NavLink
                to="/"
                end
                onClick={() => setMobileMenuOpen(false)}
                className={({ isActive }) => sidebarNavClass(isActive)}
              >
                <BusIcon className="h-4 w-4" />
                <span>My Buses</span>
              </NavLink>
              {hasOwnedBus && !activeBus && (
                <NavLink
                  to="/reports"
                  onClick={() => setMobileMenuOpen(false)}
                  className={({ isActive }) => sidebarNavClass(isActive)}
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
                    className={({ isActive }) => sidebarNavClass(isActive)}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{item.label}</span>
                    {hasTaxNotice && (
                      <span
                        aria-hidden="true"
                        title={`${taxDueCount} tax quarter due or overdue`}
                        className="ml-auto h-2 w-2 rounded-full shrink-0 bg-[#dfb032]"
                      />
                    )}
                  </NavLink>
                )
              })}
              {isAdmin && (
                <NavLink
                  to="/admin"
                  onClick={() => setMobileMenuOpen(false)}
                  className={({ isActive }) => sidebarNavClass(isActive)}
                >
                  <ShieldAlert className="h-4 w-4" />
                  <span>Admin Analytics</span>
                </NavLink>
              )}
            </div>

            <div className="pt-3 border-t border-white/10 space-y-2">
              <p className="px-2 text-xs text-[#90aba4] truncate">{user?.email}</p>
              <button
                type="button"
                onClick={handleSignOut}
                className="w-full flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-[#fca5a5] hover:bg-white/5"
              >
                <LogOut className="h-4 w-4" />
                <span>Sign out</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 lg:pl-64 pb-24 lg:pb-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 sm:py-6">{children}</div>
      </main>

      {/* Mobile Bottom Nav (<1024px) */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 h-16 bg-white border-t border-[#e2e9e6] flex items-center justify-around px-2">
        <NavLink
          to="/"
          end
          className={({ isActive }) =>
            `flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium px-2 py-1 rounded-lg ${
              isActive ? 'text-[#0d2621] font-semibold' : 'text-[#60746d]'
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
              `flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium px-2 py-1 rounded-lg ${
                isActive ? 'text-[#0d2621] font-semibold' : 'text-[#60746d]'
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
              `flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium px-2 py-1 rounded-lg ${
                isActive ? 'text-[#0d2621] font-semibold' : 'text-[#60746d]'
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
              `flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium px-2 py-1 rounded-lg ${
                isActive ? 'text-[#0d2621] font-semibold' : 'text-[#60746d]'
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
