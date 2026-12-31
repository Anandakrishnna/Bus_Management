import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { AuthProvider, useAuth } from '../contexts/AuthContext'

const mockSignInWithPassword = vi.fn()
const mockVerifyOtp = vi.fn()
const mockInvoke = vi.fn()
const mockRpc = vi.fn()

vi.mock('../lib/supabase', () => ({
  isSupabaseConfigured: true,
  supabase: {
    auth: {
      getClaims: vi.fn().mockResolvedValue({ data: null, error: null }),
      getUser: vi.fn().mockResolvedValue({ data: { user: null }, error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: vi.fn() } } }),
      signInWithPassword: (args: unknown) => mockSignInWithPassword(args),
      verifyOtp: (args: unknown) => mockVerifyOtp(args),
      signOut: vi.fn(),
    },
    functions: {
      invoke: (name: string, opts: unknown) => mockInvoke(name, opts),
    },
    rpc: (name: string, params: unknown) => mockRpc(name, params),
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
        }),
      }),
    }),
  },
}))

function SignInHarness({ onResult }: { onResult: (err: string | null) => void }) {
  const { signIn } = useAuth()
  return (
    <button
      type="button"
      onClick={async () => {
        const res = await signIn('coowner@example.com', 'ownerpass99')
        onResult(res.error)
      }}
    >
      Trigger SignIn
    </button>
  )
}

describe('AuthContext invited member sign-in fallback', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockSignInWithPassword.mockResolvedValue({ error: { message: 'Invalid login credentials' } })
    mockVerifyOtp.mockResolvedValue({ error: null })
    mockRpc.mockResolvedValue({ data: [], error: null })
  })

  it('provisions invited account via invite-signin Edge Function and submits request', async () => {
    mockInvoke.mockResolvedValue({
      data: { ok: true, action: 'verify_otp', token_hash: 'hash-123', has_invited: true },
      error: null,
    })

    const onResult = vi.fn()
    render(
      <AuthProvider>
        <SignInHarness onResult={onResult} />
      </AuthProvider>
    )

    screen.getByRole('button', { name: /trigger signin/i }).click()

    await waitFor(() => {
      expect(mockInvoke).toHaveBeenCalledWith('invite-signin', {
        body: { email: 'coowner@example.com', password: 'ownerpass99' },
      })
    })
    await waitFor(() => {
      expect(mockVerifyOtp).toHaveBeenCalledWith({
        token_hash: 'hash-123',
        type: 'magiclink',
      })
    })
    await waitFor(() => {
      expect(mockRpc).toHaveBeenCalledWith('request_bus_member_access', {
        p_email: 'coowner@example.com',
        p_code: 'ownerpass99',
      })
    })
    expect(onResult).toHaveBeenCalledWith(null)
  })

  it('returns clear guidance when account already exists with a different password', async () => {
    mockInvoke.mockResolvedValue({
      data: {
        ok: false,
        action: 'existing_account',
        error:
          'An account already exists for this email. Sign in with your own account password first (or click Forgot password?), then click Join Bus and enter this invite password/code.',
      },
      error: null,
    })

    const onResult = vi.fn()
    render(
      <AuthProvider>
        <SignInHarness onResult={onResult} />
      </AuthProvider>
    )

    screen.getByRole('button', { name: /trigger signin/i }).click()

    await waitFor(() => {
      expect(onResult).toHaveBeenCalledWith(
        expect.stringContaining('An account already exists for this email')
      )
    })
    expect(mockVerifyOtp).not.toHaveBeenCalled()
  })
})
