import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import type { User } from '@supabase/supabase-js'
import { isSupabaseConfigured, supabase } from '../lib/supabase'
import type { Bus, BusRole, BusWithRole } from '../types/database'

interface AuthContextValue {
  user: User | null
  claimsSub: string | null
  loading: boolean
  membershipsLoading: boolean
  buses: BusWithRole[]
  isAdmin: boolean
  isAuthenticated: boolean
  signIn: (email: string, password: string) => Promise<{ error: string | null }>
  signUp: (
    email: string,
    password: string,
    fullName?: string
  ) => Promise<{ error: string | null; needsEmailConfirmation: boolean }>
  verifySignUpOtp: (email: string, token: string) => Promise<{ error: string | null }>
  resendSignUpOtp: (email: string) => Promise<{ error: string | null }>
  sendPasswordReset: (email: string) => Promise<{ error: string | null }>
  updatePassword: (newPassword: string) => Promise<{ error: string | null }>
  signOut: () => Promise<void>
  refreshMemberships: () => Promise<void>
  getBusRole: (busId: string | undefined) => BusRole | null
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [claimsSub, setClaimsSub] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [membershipsLoading, setMembershipsLoading] = useState(false)
  const [buses, setBuses] = useState<BusWithRole[]>([])
  const [isAdmin, setIsAdmin] = useState(false)

  const loadMemberships = useCallback(async (userId: string) => {
    setMembershipsLoading(true)
    try {
      const [ownerRes, managerRes, adminRes, busesRes] = await Promise.all([
        supabase.from('bus_owners').select('bus_id').eq('owner_id', userId),
        supabase.from('bus_managers').select('bus_id').eq('manager_id', userId),
        supabase.from('app_admins').select('user_id').eq('user_id', userId).maybeSingle(),
        supabase.from('buses').select('*').order('created_at', { ascending: true }),
      ])

      const ownerBusIds = new Set((ownerRes.data ?? []).map((r) => r.bus_id as string))
      const managerBusIds = new Set((managerRes.data ?? []).map((r) => r.bus_id as string))

      const combined: BusWithRole[] = ((busesRes.data ?? []) as Bus[])
        .filter((bus) => ownerBusIds.has(bus.id) || managerBusIds.has(bus.id))
        .map((bus) => ({
          ...bus,
          // Owners take precedence if attached to both tables
          role: ownerBusIds.has(bus.id) ? 'owner' : 'manager',
        }))

      setBuses(combined)
      setIsAdmin(Boolean(adminRes.data))
    } catch (err) {
      console.error('Failed to load bus memberships:', err)
    } finally {
      setMembershipsLoading(false)
    }
  }, [])

  const syncAuth = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setLoading(false)
      return
    }

    try {
      // Verify token cryptographically via JWKS / Auth server (preferred over getSession)
      const { data: claimsData, error: claimsError } = await supabase.auth.getClaims()
      const sub = !claimsError && claimsData?.claims?.sub ? String(claimsData.claims.sub) : null

      if (!sub) {
        setClaimsSub(null)
        setUser(null)
        setBuses([])
        setIsAdmin(false)
        return
      }

      setClaimsSub(sub)
      const { data: userData, error: userError } = await supabase.auth.getUser()

      if (userError || !userData.user) {
        setClaimsSub(null)
        setUser(null)
        setBuses([])
        setIsAdmin(false)
        return
      }

      setUser(userData.user)
      await loadMemberships(userData.user.id)
    } finally {
      setLoading(false)
    }
  }, [loadMemberships])

  useEffect(() => {
    let active = true
    void syncAuth()

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (!active) return
      if (event === 'SIGNED_OUT') {
        setClaimsSub(null)
        setUser(null)
        setBuses([])
        setIsAdmin(false)
        setLoading(false)
        return
      }
      // Defer auth calls outside onAuthStateChange so GoTrueClient releases its lock first
      window.setTimeout(() => {
        if (active) void syncAuth()
      }, 0)
    })

    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [syncAuth])

  const tryAutoSubmitInviteRequest = useCallback(async (email: string, code: string) => {
    const cleanEmail = email.trim().toLowerCase()
    const cleanCode = code.trim()
    if (!cleanEmail || !cleanCode || typeof supabase.rpc !== 'function') return
    try {
      await supabase.rpc('request_bus_member_access', {
        p_email: cleanEmail,
        p_code: cleanCode,
      })
    } catch {
      // Ignore when normal login password is not a pending invite code
    }
  }, [])

  const signIn = useCallback(
    async (email: string, password: string) => {
      const cleanEmail = email.trim()
      const { error } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      })

      if (!error) {
        await tryAutoSubmitInviteRequest(cleanEmail, password)
        return { error: null }
      }

      if (typeof supabase.functions?.invoke === 'function') {
        try {
          const { data: inviteData, error: fnErr } = await supabase.functions.invoke<{
            ok?: boolean
            action?: string
            token_hash?: string
            error?: string
          }>('invite-signin', {
            body: {
              email: cleanEmail.toLowerCase(),
              password: password.trim(),
            },
          })

          if (!fnErr && inviteData) {
            if (inviteData.action === 'existing_account' && inviteData.error) {
              return { error: inviteData.error }
            }

            if (inviteData.ok && inviteData.token_hash) {
              const { error: otpErr } = await supabase.auth.verifyOtp({
                token_hash: inviteData.token_hash,
                type: 'magiclink',
              })
              if (otpErr) {
                return { error: otpErr.message }
              }
              await tryAutoSubmitInviteRequest(cleanEmail, password)
              return { error: null }
            }
          }
        } catch {
          // Fall through to primary signIn error message
        }
      }

      return { error: error.message }
    },
    [tryAutoSubmitInviteRequest]
  )

  const signUp = useCallback(async (email: string, password: string, fullName?: string) => {
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        emailRedirectTo: `${window.location.origin}/`,
        data: fullName?.trim() ? { full_name: fullName.trim() } : undefined,
      },
    })
    if (error) {
      return { error: error.message, needsEmailConfirmation: false }
    }
    if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      return {
        error: 'An account with this email already exists. Please sign in instead.',
        needsEmailConfirmation: false,
      }
    }
    const needsEmailConfirmation = Boolean(data.user && !data.session)
    return { error: null, needsEmailConfirmation }
  }, [])

  const verifySignUpOtp = useCallback(async (email: string, token: string) => {
    const { error } = await supabase.auth.verifyOtp({
      email: email.trim(),
      token: token.trim(),
      type: 'signup',
    })
    return { error: error ? error.message : null }
  }, [])

  const resendSignUpOtp = useCallback(async (email: string) => {
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email: email.trim(),
      options: {
        emailRedirectTo: `${window.location.origin}/`,
      },
    })
    return { error: error ? error.message : null }
  }, [])

  const sendPasswordReset = useCallback(async (email: string) => {
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/reset-password`,
    })
    return { error: error ? error.message : null }
  }, [])

  const updatePassword = useCallback(async (newPassword: string) => {
    const { error } = await supabase.auth.updateUser({ password: newPassword })
    return { error: error ? error.message : null }
  }, [])

  const signOut = useCallback(async () => {
    await supabase.auth.signOut()
    setClaimsSub(null)
    setUser(null)
    setBuses([])
    setIsAdmin(false)
  }, [])

  const refreshMemberships = useCallback(async () => {
    if (user?.id) {
      await loadMemberships(user.id)
    }
  }, [loadMemberships, user?.id])

  const getBusRole = useCallback(
    (busId: string | undefined): BusRole | null => {
      if (!busId) return null
      return buses.find((b) => b.id === busId)?.role ?? null
    },
    [buses]
  )

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      claimsSub,
      loading,
      membershipsLoading,
      buses,
      isAdmin,
      isAuthenticated: Boolean(claimsSub && user),
      signIn,
      signUp,
      verifySignUpOtp,
      resendSignUpOtp,
      sendPasswordReset,
      updatePassword,
      signOut,
      refreshMemberships,
      getBusRole,
    }),
    [
      user,
      claimsSub,
      loading,
      membershipsLoading,
      buses,
      isAdmin,
      signIn,
      signUp,
      verifySignUpOtp,
      resendSignUpOtp,
      sendPasswordReset,
      updatePassword,
      signOut,
      refreshMemberships,
      getBusRole,
    ]
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider')
  }
  return ctx
}
