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
  registration_year: number | null
  brake_date: string | null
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

export type BusInviteStatus = 'invited' | 'requested' | 'approved' | 'rejected' | 'cancelled'

export interface BusMemberInvite {
  id: string
  bus_id: string
  invited_email: string
  role: BusRole
  status: BusInviteStatus
  invited_by: string
  requested_by: string | null
  requester_name: string | null
  requested_at: string | null
  reviewed_at: string | null
  created_at: string
  can_review: boolean
}

export interface MyBusAccessRequest {
  id: string
  bus_id: string
  registration_number: string
  bus_name: string | null
  role: BusRole
  status: BusInviteStatus
  requested_at: string | null
  reviewed_at: string | null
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

export interface BusTyre {
  id: string
  bus_id: string
  position_label: string
  purchase_date: string | null
  purchase_amount: number | null
  serial_number: string | null
  case_number: number
  notes: string | null
  created_at: string
  updated_at: string
}

export type TyreCaseType = 'initial' | 'resole'

export interface BusTyreCase {
  id: string
  tyre_id: string
  bus_id: string
  case_number: number
  case_type: TyreCaseType
  event_date: string
  amount: number
  serial_number: string | null
  notes: string | null
  created_at: string
}

export interface BusTyrePosition {
  id: string
  tyre_id: string
  bus_id: string
  position_label: string
  changed_date: string
  notes: string | null
  created_at: string
}

export interface MechanicalWork {
  id: string
  bus_id: string
  work_date: string
  part_name: string
  part_cost: number
  labor_cost: number
  notes: string | null
  created_at: string
}

export interface NonMechanicalLabor {
  id: string
  bus_id: string
  work_date: string
  description: string
  cost: number
  notes: string | null
  created_at: string
}

export interface BusBreakExpense {
  id: string
  bus_id: string
  expense_date: string
  work_type: string
  shop_name: string
  amount: number
  notes: string | null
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

export interface AdminOverviewStats {
  total_users: number
  logged_in_last_24h: number
  logged_in_last_7d: number
  logged_in_last_30d: number
  total_owners: number
  total_managers: number
  total_buses: number
  sheets_last_7_days: number
  sheets_last_30_days: number
  open_errors_count: number
  resolved_errors_count: number
}

export interface AdminMemberActivity {
  user_id: string
  email: string
  full_name: string | null
  created_at: string
  last_sign_in_at: string | null
  owned_buses_count: number
  managed_buses_count: number
  sheets_logged_count: number
}

export interface AppErrorLog {
  id: string
  user_id: string | null
  user_email: string | null
  route: string
  module: string
  error_message: string
  submitted_input: Record<string, unknown> | null
  status: 'open' | 'resolved'
  resolved_at: string | null
  resolved_by: string | null
  created_at: string
}
