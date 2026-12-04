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

export interface BusMember {
  user_id: string
  role: BusRole
  email: string
  full_name: string | null
  created_at: string
}

export interface DailySheetCustomField {
  id?: string
  sheet_id?: string
  label: string
  amount: number
}

export interface DailySheet {
  id: string
  bus_id: string
  sheet_date: string
  driver_name: string | null
  conductor_name: string | null
  cleaner_name: string | null
  driver_wage: number
  conductor_wage: number
  cleaner_wage: number
  diesel: number
  oil_grease: number
  tyre: number
  spare_parts: number
  workshop: number
  stand_fee: number
  washing: number
  others_amount: number
  others_note: string | null
  collection: number
  created_by: string | null
  created_at: string
  updated_at: string
}

export interface DailySheetComputed extends DailySheet {
  batha: number
  expense: number
  balance: number
}

export interface BusTaxRecord {
  id: string
  bus_id: string
  due_date: string
  amount: number | null
  status: 'pending' | 'paid'
  paid_date: string | null
  notes: string | null
  created_at: string
  updated_at: string
}

export interface BusInsurance {
  id: string
  bus_id: string
  policy_number: string | null
  provider: string | null
  start_date: string | null
  expiry_date: string
  premium_amount: number | null
  created_at: string
  updated_at: string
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
