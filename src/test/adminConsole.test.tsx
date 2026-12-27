import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { AdminApp } from '../admin/AdminApp'

const mockGetClaims = vi.fn()
const mockGetUser = vi.fn()
const mockRpc = vi.fn()
const mockFrom = vi.fn()

vi.mock('../lib/supabase', () => ({
  isSupabaseConfigured: true,
  supabase: {
    auth: {
      getClaims: () => mockGetClaims(),
      getUser: () => mockGetUser(),
      signInWithPassword: vi.fn(),
      signOut: vi.fn(),
      onAuthStateChange: () => ({
        data: { subscription: { unsubscribe: vi.fn() } },
      }),
    },
    rpc: (...args: unknown[]) => mockRpc(...args),
    from: (...args: unknown[]) => mockFrom(...args),
    channel: () => ({
      on: () => ({ subscribe: () => ({}) }),
    }),
    removeChannel: vi.fn(),
  },
}))

describe('Standalone AdminApp console', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockGetClaims.mockResolvedValue({ data: { claims: { sub: 'u-1' } }, error: null })
  })

  it('denies access when signed-in user is not in app_admins', async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'u-1', email: 'client@example.com' } },
      error: null,
    })
    mockFrom.mockImplementation(() => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: null, error: null }),
        }),
      }),
    }))

    render(<AdminApp />)

    expect(await screen.findByText('Access Denied')).toBeInTheDocument()
    expect(screen.queryByText(/Error & Input Support Log/i)).not.toBeInTheDocument()
  })

  it('loads login stats, member activity, and lets admin clear an open error', async () => {
    const mockUpdateEq = vi.fn().mockResolvedValue({ error: null })
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'admin-1', email: 'admin@example.com' } },
      error: null,
    })

    mockRpc.mockImplementation(async (name: string) => {
      if (name === 'get_admin_overview_stats') {
        return {
          data: [
            {
              total_users: 4,
              logged_in_last_24h: 2,
              logged_in_last_7d: 3,
              logged_in_last_30d: 4,
              total_owners: 3,
              total_managers: 1,
              total_buses: 5,
              sheets_last_7_days: 12,
              sheets_last_30_days: 40,
              open_errors_count: 1,
              resolved_errors_count: 0,
            },
          ],
          error: null,
        }
      }
      if (name === 'get_admin_member_activity') {
        return {
          data: [
            {
              user_id: 'u-2',
              email: 'owner1@example.com',
              full_name: 'Rajesh',
              created_at: '2026-12-01T10:00:00Z',
              last_sign_in_at: new Date().toISOString(),
              owned_buses_count: 2,
              managed_buses_count: 0,
              sheets_logged_count: 10,
            },
          ],
          error: null,
        }
      }
      return { data: [], error: null }
    })

    mockFrom.mockImplementation((table: string) => {
      if (table === 'app_admins') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: { user_id: 'admin-1' }, error: null }),
            }),
          }),
        }
      }
      if (table === 'app_error_logs') {
        return {
          select: () => ({
            order: () => ({
              limit: async () => ({
                data: [
                  {
                    id: 'err-1',
                    user_id: 'u-2',
                    user_email: 'owner1@example.com',
                    route: '/buses/b1/sheets/new',
                    module: 'Daily Sheet',
                    error_message: 'A sheet already exists for 27 Dec 2026 on this bus.',
                    submitted_input: { sheetDate: '2026-12-27', collection: 9500 },
                    status: 'open',
                    resolved_at: null,
                    resolved_by: null,
                    created_at: '2026-12-27T09:00:00Z',
                  },
                ],
                error: null,
              }),
            }),
          }),
          update: () => ({
            eq: mockUpdateEq,
          }),
        }
      }
      return {}
    })

    render(<AdminApp />)

    expect(await screen.findByText('BusBase Operator Console')).toBeInTheDocument()
    expect(await screen.findByText(/A sheet already exists for 27 Dec 2026/i)).toBeInTheDocument()
    expect(screen.getByText(/9500/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /clear error/i }))
    await waitFor(() => {
      expect(mockUpdateEq).toHaveBeenCalledWith('id', 'err-1')
    })

    fireEvent.click(screen.getByRole('button', { name: /members & logins/i }))
    expect(await screen.findByText('Rajesh')).toBeInTheDocument()
    expect(screen.getByText('owner1@example.com')).toBeInTheDocument()
  })
})
