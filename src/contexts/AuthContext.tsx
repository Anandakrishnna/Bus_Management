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

  const signIn = useCallback(async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    })
    return { error: error ? error.message : null }
  }, [])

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
