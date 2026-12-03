export type BusRole = 'owner' | 'manager'

export interface Profile {
  id: string
  email: string
  full_name: string | null
  created_at: string
  updated_at: string
}

export interface Bus {
  id: string
  registration_number: string
  name: string | null
  route: string | null
  created_at: string
  updated_at: string
}

export interface BusWithRole extends Bus {
  role: BusRole
}

export interface AppUsageStats {
  total_users: number
  total_owners: number
  total_managers: number
  total_buses: number
  sheets_last_7_days: number
  sheets_last_30_days: number
  active_users_last_30_days: number
}
