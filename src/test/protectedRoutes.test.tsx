import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import {
  AdminOnlyRoute,
  BusAccessRoute,
  OwnerOnlyRoute,
  ProtectedRoute,
} from '../components/ProtectedRoute'

const mockUseAuth = vi.fn()

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => mockUseAuth(),
}))

describe('ProtectedRoute role guards', () => {
  it('redirects unauthenticated users to /login', () => {
    mockUseAuth.mockReturnValue({
      isAuthenticated: false,
      loading: false,
      membershipsLoading: false,
      buses: [],
      isAdmin: false,
      getBusRole: () => null,
    })

    render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="/login" element={<div>Login Screen</div>} />
          <Route element={<ProtectedRoute />}>
            <Route path="/" element={<div>Private Home</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    )

    expect(screen.getByText('Login Screen')).toBeInTheDocument()
    expect(screen.queryByText('Private Home')).not.toBeInTheDocument()
  })

  it('redirects manager away from owner-only Tax route to Sheets route', () => {
    mockUseAuth.mockReturnValue({
      isAuthenticated: true,
      loading: false,
      membershipsLoading: false,
      buses: [{ id: 'bus-1', registration_number: 'KL07AB1234', name: null, route: null, created_at: '', updated_at: '', role: 'manager' }],
      isAdmin: false,
      getBusRole: () => 'manager',
    })

    render(
      <MemoryRouter initialEntries={['/buses/bus-1/tax']}>
        <Routes>
          <Route element={<ProtectedRoute />}>
            <Route path="/buses/:busId" element={<BusAccessRoute />}>
              <Route path="sheets" element={<div>Sheets Allowed</div>} />
              <Route element={<OwnerOnlyRoute />}>
                <Route path="tax" element={<div>Owner Tax Only</div>} />
              </Route>
            </Route>
          </Route>
        </Routes>
      </MemoryRouter>
    )

    expect(screen.getByText('Sheets Allowed')).toBeInTheDocument()
    expect(screen.queryByText('Owner Tax Only')).not.toBeInTheDocument()
  })

  it('allows owner to access owner-only Tax route', () => {
    mockUseAuth.mockReturnValue({
      isAuthenticated: true,
      loading: false,
      membershipsLoading: false,
      buses: [{ id: 'bus-1', registration_number: 'KL07AB1234', name: null, route: null, created_at: '', updated_at: '', role: 'owner' }],
      isAdmin: false,
      getBusRole: () => 'owner',
    })

    render(
      <MemoryRouter initialEntries={['/buses/bus-1/tax']}>
        <Routes>
          <Route element={<ProtectedRoute />}>
            <Route path="/buses/:busId" element={<BusAccessRoute />}>
              <Route path="sheets" element={<div>Sheets Allowed</div>} />
              <Route element={<OwnerOnlyRoute />}>
                <Route path="tax" element={<div>Owner Tax Only</div>} />
              </Route>
            </Route>
          </Route>
        </Routes>
      </MemoryRouter>
    )

    expect(screen.getByText('Owner Tax Only')).toBeInTheDocument()
  })

  it('blocks non-admin from /admin route', () => {
    mockUseAuth.mockReturnValue({
      isAuthenticated: true,
      loading: false,
      membershipsLoading: false,
      buses: [],
      isAdmin: false,
      getBusRole: () => null,
    })

    render(
      <MemoryRouter initialEntries={['/admin']}>
        <Routes>
          <Route path="/" element={<div>Home Redirect</div>} />
          <Route element={<ProtectedRoute />}>
            <Route element={<AdminOnlyRoute />}>
              <Route path="/admin" element={<div>Admin View</div>} />
            </Route>
          </Route>
        </Routes>
      </MemoryRouter>
    )

    expect(screen.getByText('Home Redirect')).toBeInTheDocument()
    expect(screen.queryByText('Admin View')).not.toBeInTheDocument()
  })
})
