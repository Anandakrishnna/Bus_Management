import { computeMechanicalTotal } from './businessModules'
import { isResoleCase } from './tyreLifecycle'
import type {
  BusBreakExpense,
  BusInsurance,
  BusTaxRecord,
  BusTyre,
  BusTyreCase,
  BusWithRole,
  DailySheetComputed,
  MechanicalWork,
  NonMechanicalLabor,
} from '../types/database'

export interface ReportDataBundle {
  buses: BusWithRole[]
  sheets: DailySheetComputed[]
  customTotalsBySheetId?: Record<string, number>
  mechanicalWorks: MechanicalWork[]
  nonMechanicalLabor: NonMechanicalLabor[]
  taxRecords: BusTaxRecord[]
  insurancePolicies: BusInsurance[]
  tyreResoles?: BusTyreCase[]
  tyrePurchases?: BusTyre[]
  breakExpenses?: BusBreakExpense[]
}

export interface BusProfitabilityRow {
  busId: string
  registrationNumber: string
  busName: string | null
  sheetsCount: number
  collection: number
  batha: number
  sheetExpense: number
  sheetBalance: number
  mechanicalCost: number
  tyreModuleCost: number
  nonMechanicalCost: number
  taxPaidCost: number
  insurancePremiumCost: number
  breakExpenseCost?: number
  overheadsTotal: number
  netProfit: number
}

export interface TimeSeriesPoint {
  period: string
  collection: number
  expense: number
  balance: number
}

export interface ExpenseCategoryPoint {
  category: string
  amount: number
}

function round2(n: number): number {
  return Math.round((Number.isFinite(n) ? n : 0) * 100) / 100
}

export function buildBusProfitabilityRows(bundle: ReportDataBundle): BusProfitabilityRow[] {
  const ownerBuses = bundle.buses.filter((b) => b.role === 'owner')
  const map = new Map<string, BusProfitabilityRow>()

  for (const bus of ownerBuses) {
    map.set(bus.id, {
      busId: bus.id,
      registrationNumber: bus.registration_number,
      busName: bus.name,
      sheetsCount: 0,
      collection: 0,
      batha: 0,
      sheetExpense: 0,
      sheetBalance: 0,
      mechanicalCost: 0,
      tyreModuleCost: 0,
      nonMechanicalCost: 0,
      taxPaidCost: 0,
      insurancePremiumCost: 0,
      breakExpenseCost: 0,
      overheadsTotal: 0,
      netProfit: 0,
    })
  }

  for (const s of bundle.sheets) {
    const row = map.get(s.bus_id)
    if (!row) continue
    row.sheetsCount += 1
    row.collection = round2(row.collection + (Number(s.collection) || 0))
    row.batha = round2(row.batha + (Number(s.batha) || 0))
    row.sheetExpense = round2(row.sheetExpense + (Number(s.expense) || 0))
    row.sheetBalance = round2(row.sheetBalance + (Number(s.balance) || 0))
  }

  for (const m of bundle.mechanicalWorks) {
    const row = map.get(m.bus_id)
    if (!row) continue
    row.mechanicalCost = round2(
      row.mechanicalCost + computeMechanicalTotal(Number(m.part_cost), Number(m.labor_cost))
    )
  }

  for (const l of bundle.nonMechanicalLabor) {
    const row = map.get(l.bus_id)
    if (!row) continue
    row.nonMechanicalCost = round2(row.nonMechanicalCost + (Number(l.cost) || 0))
  }

  for (const t of bundle.taxRecords) {
    const row = map.get(t.bus_id)
    if (!row || t.status !== 'paid') continue
    row.taxPaidCost = round2(row.taxPaidCost + (Number(t.amount) || 0))
  }

  for (const ins of bundle.insurancePolicies) {
    const row = map.get(ins.bus_id)
    if (!row) continue
    row.insurancePremiumCost = round2(
      row.insurancePremiumCost + (Number(ins.premium_amount) || 0)
    )
  }

  for (const t of bundle.tyrePurchases ?? []) {
    const row = map.get(t.bus_id)
    if (!row) continue
    row.tyreModuleCost = round2(row.tyreModuleCost + (Number(t.purchase_amount) || 0))
  }

  for (const c of bundle.tyreResoles ?? []) {
    const row = map.get(c.bus_id)
    if (!row || !isResoleCase(c)) continue
    row.tyreModuleCost = round2(row.tyreModuleCost + (Number(c.amount) || 0))
  }

  for (const b of bundle.breakExpenses ?? []) {
    const row = map.get(b.bus_id)
    if (!row) continue
    row.breakExpenseCost = round2((row.breakExpenseCost ?? 0) + (Number(b.amount) || 0))
  }

  for (const row of map.values()) {
    row.overheadsTotal = round2(
      row.mechanicalCost +
        row.tyreModuleCost +
        row.nonMechanicalCost +
        row.taxPaidCost +
        row.insurancePremiumCost +
        (row.breakExpenseCost ?? 0)
    )
    row.netProfit = round2(row.sheetBalance - row.overheadsTotal)
  }

  return Array.from(map.values())
}

export function buildTimeSeries(
  sheets: DailySheetComputed[],
  groupBy: 'day' | 'month'
): TimeSeriesPoint[] {
  const grouped = new Map<string, TimeSeriesPoint>()

  for (const s of sheets) {
    const period = groupBy === 'month' ? s.sheet_date.slice(0, 7) : s.sheet_date
    const existing = grouped.get(period) ?? {
      period,
      collection: 0,
      expense: 0,
      balance: 0,
    }
    existing.collection = round2(existing.collection + (Number(s.collection) || 0))
    existing.expense = round2(existing.expense + (Number(s.expense) || 0))
    existing.balance = round2(existing.balance + (Number(s.balance) || 0))
    grouped.set(period, existing)
  }

  return Array.from(grouped.values()).sort((a, b) => a.period.localeCompare(b.period))
}

export function buildExpenseBreakdown(
  sheets: DailySheetComputed[],
  mechanicalCost: number,
  nonMechanicalCost: number,
  taxPaidCost: number,
  insurancePremiumCost: number,
  tyreModuleCost = 0,
  breakExpenseCost = 0
): ExpenseCategoryPoint[] {
  const sums = {
    Batha: 0,
    Diesel: 0,
    'Oil & Grease': 0,
    'Tyre / Spares / Workshop': round2(tyreModuleCost),
    'Stand / Washing / Others': 0,
    'Custom Items': 0,
    'Mechanical & Labor': round2(mechanicalCost + nonMechanicalCost),
    'Break Work & Shop': round2(breakExpenseCost),
    'Tax & Insurance': round2(taxPaidCost + insurancePremiumCost),
  }

  for (const s of sheets) {
    const batha = Number(s.batha) || 0
    const diesel = Number(s.diesel) || 0
    const oil = Number(s.oil_grease) || 0
    const maint =
      (Number(s.tyre) || 0) + (Number(s.spare_parts) || 0) + (Number(s.workshop) || 0)
    const misc =
      (Number(s.stand_fee) || 0) + (Number(s.washing) || 0) + (Number(s.others_amount) || 0)
    const fixedTotal = batha + diesel + oil + maint + misc
    const custom = Math.max(0, round2((Number(s.expense) || 0) - fixedTotal))

    sums.Batha = round2(sums.Batha + batha)
    sums.Diesel = round2(sums.Diesel + diesel)
    sums['Oil & Grease'] = round2(sums['Oil & Grease'] + oil)
    sums['Tyre / Spares / Workshop'] = round2(sums['Tyre / Spares / Workshop'] + maint)
    sums['Stand / Washing / Others'] = round2(sums['Stand / Washing / Others'] + misc)
    sums['Custom Items'] = round2(sums['Custom Items'] + custom)
  }

  return Object.entries(sums)
    .map(([category, amount]) => ({ category, amount }))
    .filter((item) => item.amount > 0)
}

function escapeCsvCell(val: string | number | null | undefined): string {
  const str = val == null ? '' : String(val)
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

export function generateProfitabilityCsv(rows: BusProfitabilityRow[]): string {
  const headers = [
    'Registration Number',
    'Bus Name',
    'Sheets Logged',
    'Collection',
    'Batha',
    'Sheet Expense',
    'Sheet Balance',
    'Mechanical Cost',
    'Tyre Resole & Purchase',
    'Non-Mechanical Labor',
    'Tax Paid',
    'Insurance Premium',
    'Break Expenses',
    'Total Overheads',
    'Net Business P&L',
  ]

  const lines = [headers.map(escapeCsvCell).join(',')]
  for (const r of rows) {
    lines.push(
      [
        r.registrationNumber,
        r.busName ?? '',
        r.sheetsCount,
        r.collection,
        r.batha,
        r.sheetExpense,
        r.sheetBalance,
        r.mechanicalCost,
        r.tyreModuleCost,
        r.nonMechanicalCost,
        r.taxPaidCost,
        r.insurancePremiumCost,
        r.breakExpenseCost ?? 0,
        r.overheadsTotal,
        r.netProfit,
      ]
        .map(escapeCsvCell)
        .join(',')
    )
  }

  return lines.join('\n')
}
