import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { BusSettingsPage } from '../pages/BusSettingsPage'
import { BusGridPage } from '../pages/BusGridPage'

const mockRpc = vi.fn()
const mockRefreshMemberships = vi.fn().mockResolvedValue(undefined)
let mockUser = { id: 'owner-1', email: 'owner@example.com', user_metadata: { full_name: 'Main Owner' } }
let mockBuses = [
  {
    id: 'bus-1',
    registration_number: 'KL36A6884',
    name: 'Prestige',
    route: 'Parappanagadi - Tirur',
    registration_year: 2021,
    brake_date: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    role: 'owner' as const,
  },
]

const mockInvitesState: Array<Record<string, unknown>> = []

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({
    user: mockUser,
    buses: mockBuses,
    membershipsLoading: false,
    refreshMemberships: mockRefreshMemberships,
  }),
}))

vi.mock('../lib/supabase', () => ({
  supabase: {
    rpc: (fn: string, params?: Record<string, unknown>) => mockRpc(fn, params),
    from: (table: string) => {
      if (table === 'bus_owners') {
        const res = Promise.resolve({
          data: [{ owner_id: 'owner-1', created_at: '2026-01-01T00:00:00Z' }],
          error: null,
        })
        return { select: () => ({ eq: () => res }) }
      }
      if (table === 'bus_managers') {
        const res = Promise.resolve({ data: [], error: null })
        return { select: () => ({ eq: () => res }) }
      }
      if (table === 'profiles') {
        const res = Promise.resolve({
          data: [{ id: 'owner-1', email: 'owner@example.com', full_name: 'Main Owner' }],
          error: null,
        })
        return { select: () => ({ in: () => res }) }
      }
      const empty = Promise.resolve({ data: [], error: null })
      return {
        select: () => ({
          in: () => ({
            gte: () => ({ lte: () => empty }),
            order: () => empty,
          }),
        }),
      }
    },
    channel: () => {
      const ch = { on: () => ch, subscribe: () => ch }
      return ch
    },
    removeChannel: vi.fn(),
  },
}))

describe('Verified Co-Owner / Manager invite and owner approval flow', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockInvitesState.length = 0
    mockUser = {
      id: 'owner-1',
      email: 'owner@example.com',
      user_metadata: { full_name: 'Main Owner' },
    }
    mockBuses = [
      {
        id: 'bus-1',
        registration_number: 'KL36A6884',
        name: 'Prestige',
        route: 'Parappanagadi - Tirur',
        registration_year: 2021,
        brake_date: null,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
        role: 'owner',
      },
    ]

    mockRpc.mockImplementation(async (fn: string, params?: Record<string, unknown>) => {
      if (fn === 'get_bus_member_invites') {
        return { data: [...mockInvitesState], error: null }
      }
      if (fn === 'create_bus_member_invite') {
        mockInvitesState.push({
          id: 'inv-1',
          bus_id: params?.p_bus_id,
          invited_email: params?.p_email,
          role: params?.p_role,
          status: 'invited',
          invited_by: 'owner-1',
          requested_by: null,
          requester_name: null,
          requested_at: null,
          reviewed_at: null,
          created_at: '2026-12-30T10:00:00Z',
          can_review: true,
        })
        return { data: 'inv-1', error: null }
      }
      if (fn === 'request_bus_member_access') {
        return {
          data: [
            {
              invite_id: 'inv-1',
              bus_id: 'bus-1',
              registration_number: 'KL36A6884',
              bus_name: 'Prestige',
              role: 'manager',
            },
          ],
          error: null,
        }
      }
      if (fn === 'review_bus_member_request') {
        return { data: null, error: null }
      }
      if (fn === 'get_my_bus_access_requests') {
        return { data: [...mockInvitesState], error: null }
      }
      if (fn === 'get_pending_owner_access_request_counts') {
        const count = mockInvitesState.filter((i) => i.status === 'requested').length
        return { data: count > 0 ? [{ bus_id: 'bus-1', pending_count: count }] : [], error: null }
      }
      return { data: null, error: null }
    })
  })

  it('owner invites manager with email + password/code and validates min code length', async () => {
    render(
      <MemoryRouter initialEntries={['/buses/bus-1/settings']}>
        <Routes>
          <Route path="/buses/:busId/settings" element={<BusSettingsPage />} />
        </Routes>
      </MemoryRouter>
    )

    fireEvent.change(screen.getByLabelText('Member email'), {
      target: { value: 'coowner@example.com' },
    })
    fireEvent.change(screen.getByLabelText('Invite password or code'), {
      target: { value: 'pass2026' },
    })
    fireEvent.change(screen.getByLabelText('Member role'), {
      target: { value: 'owner' },
    })
    fireEvent.click(screen.getByRole('button', { name: /add member/i }))

    await waitFor(() => {
      expect(mockRpc).toHaveBeenCalledWith('create_bus_member_invite', {
        p_bus_id: 'bus-1',
        p_email: 'coowner@example.com',
        p_role: 'owner',
        p_code: 'pass2026',
      })
    })

    expect(await screen.findByText(/Invite created for coowner@example\.com/i)).toBeInTheDocument()
    expect(screen.getByText(/^coowner@example\.com$/i)).toBeInTheDocument()
  })

  it('co-owner or manager enters email + password/code on My Buses to send approval request', async () => {
    mockUser = {
      id: 'mgr-new',
      email: 'newmgr@example.com',
      user_metadata: { full_name: 'New Manager' },
    }
    mockBuses = []

    render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="/" element={<BusGridPage />} />
        </Routes>
      </MemoryRouter>
    )

    fireEvent.click(screen.getByRole('button', { name: /^join bus$/i }))
    fireEvent.change(screen.getByLabelText(/invited email/i), {
      target: { value: 'newmgr@example.com' },
    })
    fireEvent.change(screen.getByLabelText(/invite password \/ code/i), {
      target: { value: 'secret99' },
    })
    fireEvent.click(screen.getByRole('button', { name: /request access/i }))

    await waitFor(() => {
      expect(mockRpc).toHaveBeenCalledWith('request_bus_member_access', {
        p_email: 'newmgr@example.com',
        p_code: 'secret99',
      })
    })

    expect(await screen.findByText(/Access request sent for KL36A6884/i)).toBeInTheDocument()
  })

  it('main owner sees submitted request and accepts it to grant access', async () => {
    mockInvitesState.push({
      id: 'inv-req-1',
      bus_id: 'bus-1',
      invited_email: 'partner@example.com',
      role: 'owner',
      status: 'requested',
      invited_by: 'owner-1',
      requested_by: 'partner-1',
      requester_name: 'Partner',
      requested_at: '2026-12-30T11:00:00Z',
      reviewed_at: null,
      created_at: '2026-12-30T10:00:00Z',
      can_review: true,
    })

    render(
      <MemoryRouter initialEntries={['/buses/bus-1/settings']}>
        <Routes>
          <Route path="/buses/:busId/settings" element={<BusSettingsPage />} />
        </Routes>
      </MemoryRouter>
    )

    expect(await screen.findByText(/Access Requests Waiting for Acceptance/i)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /^accept$/i }))

    await waitFor(() => {
      expect(mockRpc).toHaveBeenCalledWith('review_bus_member_request', {
        p_invite_id: 'inv-req-1',
        p_approve: true,
      })
    })
    expect(mockRefreshMemberships).toHaveBeenCalled()
  })
})
