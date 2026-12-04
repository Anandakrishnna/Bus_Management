import { Navigate, Outlet, useLocation, useParams } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'

function FullPageLoader() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50">
      <div className="flex flex-col items-center gap-3">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-slate-300 border-t-slate-900" />
        <p className="text-sm font-medium text-slate-600">Verifying session…</p>
      </div>
    </div>
  )
}

export function ProtectedRoute() {
  const { isAuthenticated, loading } = useAuth()
  const location = useLocation()

  if (loading) return <FullPageLoader />

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />
  }

  return <Outlet />
}

export function PublicOnlyRoute() {
  const { isAuthenticated, loading } = useAuth()
  const location = useLocation()
  const from = (location.state as { from?: { pathname: string } } | null)?.from?.pathname || '/'

  if (loading) return <FullPageLoader />

  if (isAuthenticated) {
    return <Navigate to={from} replace />
  }

  return <Outlet />
}

export function BusAccessRoute() {
  const { busId } = useParams<{ busId: string }>()
  const { buses, membershipsLoading } = useAuth()

  if (membershipsLoading) return <FullPageLoader />

  const bus = buses.find((b) => b.id === busId)
  if (!bus) {
    return <Navigate to="/" replace />
  }

  return <Outlet />
}

export function OwnerOnlyRoute() {
  const { busId } = useParams<{ busId: string }>()
  const { getBusRole, membershipsLoading } = useAuth()

  if (membershipsLoading) return <FullPageLoader />

  const role = getBusRole(busId)
  if (role !== 'owner') {
    // Managers are restricted to current-month collection sheets only
    return <Navigate to={busId ? `/buses/${busId}/sheets` : '/'} replace />
  }

  return <Outlet />
}

export function AdminOnlyRoute() {
  const { isAdmin, membershipsLoading } = useAuth()

  if (membershipsLoading) return <FullPageLoader />

  if (!isAdmin) {
    return <Navigate to="/" replace />
  }

  return <Outlet />
}

export function AnyOwnerRoute() {
  const { buses, membershipsLoading } = useAuth()

  if (membershipsLoading) return <FullPageLoader />

  const hasAnyOwnedBus = buses.some((b) => b.role === 'owner')
  if (!hasAnyOwnedBus) {
    return <Navigate to="/" replace />
  }

  return <Outlet />
}
