import { computeMechanicalTotal } from './businessModules'
import { isResoleCase } from './tyreLifecycle'
import type {
  Bus,
  BusBreakExpense,
  BusInsurance,
  BusTaxRecord,
  BusTyre,
  BusTyreCase,
  DailySheetComputed,
  DailySheetCustomField,
  MechanicalWork,
  NonMechanicalLabor,
} from '../types/database'

export interface MonthlyExportInput {
  bus: Pick<Bus, 'registration_number' | 'name' | 'route'>
  yearMonth: string
  sheets: DailySheetComputed[]
  customFields: DailySheetCustomField[]
  mechanicalWorks: MechanicalWork[]
  nonMechanicalLabor: NonMechanicalLabor[]
  taxRecords: BusTaxRecord[]
  insurancePolicies: BusInsurance[]
  tyreResoles?: BusTyreCase[]
  tyrePurchases?: BusTyre[]
  breakExpenses?: BusBreakExpense[]
}

export interface MonthlyExportSummary {
  daysLogged: number
  totalCollection: number
  totalSheetExpense: number
  wholeCollectionBalance: number
  mechanicalTotal: number
  nonMechanicalTotal: number
  taxPaidTotal: number
  insuranceTotal: number
  tyreResoleTotal: number
  breakExpenseTotal: number
  totalDeductions: number
  finalNetBalance: number
}

export interface MonthlyWorkbookMatrices {
  summary: MonthlyExportSummary
  summaryRows: Array<Array<string | number>>
  dailySheetRows: Array<Array<string | number>>
  expensesRows: Array<Array<string | number>>
}

function round2(n: number): number {
  return Math.round((Number.isFinite(n) ? n : 0) * 100) / 100
}

export function buildMonthlyWorkbookMatrices(input: MonthlyExportInput): MonthlyWorkbookMatrices {
  const sortedSheets = [...input.sheets].sort((a, b) => a.sheet_date.localeCompare(b.sheet_date))
  const sortedMech = [...input.mechanicalWorks].sort((a, b) =>
    a.work_date.localeCompare(b.work_date)
  )
  const sortedLabor = [...input.nonMechanicalLabor].sort((a, b) =>
    a.work_date.localeCompare(b.work_date)
  )

  const customBySheet = new Map<string, DailySheetCustomField[]>()
  for (const cf of input.customFields) {
    if (!cf.sheet_id) continue
    const list = customBySheet.get(cf.sheet_id) ?? []
    list.push(cf)
    customBySheet.set(cf.sheet_id, list)
  }

  let totalCollection = 0
  let totalSheetExpense = 0
  let wholeCollectionBalance = 0
  let sumDriverWage = 0
  let sumConductorWage = 0
  let sumCleanerWage = 0
  let sumBatha = 0
  let sumDiesel = 0
  let sumOilGrease = 0
  let sumTyre = 0
  let sumSpareParts = 0
  let sumWorkshop = 0
  let sumStandFee = 0
  let sumWashing = 0
  let sumOthers = 0
  let sumCustom = 0

  const dailySheetRows: Array<Array<string | number>> = [
    [
      'Date',
      'Driver',
      'Conductor',
      'Cleaner',
      'Driver Wage',
      'Conductor Wage',
      'Cleaner Wage',
      'Batha',
      'Diesel',
      'Oil/Grease',
      'Tyre',
      'Spare Parts',
      'Workshop',
      'Stand Fee',
      'Washing',
      'Others',
      'Others Note',
      'Custom Items',
      'Custom Total',
      'Sheet Expense',
      'Collection',
      'Daily Balance',
    ],
  ]

  for (const s of sortedSheets) {
    const items = customBySheet.get(s.id) ?? []
    const customLabelText = items.map((i) => `${i.label}: ${Number(i.amount)}`).join('; ')
    const customTotal = round2(items.reduce((acc, i) => acc + (Number(i.amount) || 0), 0))

    const driverWage = Number(s.driver_wage) || 0
    const conductorWage = Number(s.conductor_wage) || 0
    const cleanerWage = Number(s.cleaner_wage) || 0
    const batha = Number(s.batha) || 0
    const diesel = Number(s.diesel) || 0
    const oilGrease = Number(s.oil_grease) || 0
    const tyre = Number(s.tyre) || 0
    const spareParts = Number(s.spare_parts) || 0
    const workshop = Number(s.workshop) || 0
    const standFee = Number(s.stand_fee) || 0
    const washing = Number(s.washing) || 0
    const others = Number(s.others_amount) || 0
    const sheetExpense = Number(s.expense) || 0
    const collection = Number(s.collection) || 0
    const balance = Number(s.balance) || 0

    sumDriverWage = round2(sumDriverWage + driverWage)
    sumConductorWage = round2(sumConductorWage + conductorWage)
    sumCleanerWage = round2(sumCleanerWage + cleanerWage)
    sumBatha = round2(sumBatha + batha)
    sumDiesel = round2(sumDiesel + diesel)
    sumOilGrease = round2(sumOilGrease + oilGrease)
    sumTyre = round2(sumTyre + tyre)
    sumSpareParts = round2(sumSpareParts + spareParts)
    sumWorkshop = round2(sumWorkshop + workshop)
    sumStandFee = round2(sumStandFee + standFee)
    sumWashing = round2(sumWashing + washing)
    sumOthers = round2(sumOthers + others)
    sumCustom = round2(sumCustom + customTotal)
    totalSheetExpense = round2(totalSheetExpense + sheetExpense)
    totalCollection = round2(totalCollection + collection)
    wholeCollectionBalance = round2(wholeCollectionBalance + balance)

    dailySheetRows.push([
      s.sheet_date,
      s.driver_name ?? '',
      s.conductor_name ?? '',
      s.cleaner_name ?? '',
      driverWage,
      conductorWage,
      cleanerWage,
      batha,
      diesel,
      oilGrease,
      tyre,
      spareParts,
      workshop,
      standFee,
      washing,
      others,
      s.others_note ?? '',
      customLabelText,
      customTotal,
      sheetExpense,
      collection,
      balance,
    ])
  }

  let mechanicalTotal = 0
  for (const m of sortedMech) {
    mechanicalTotal = round2(
      mechanicalTotal + computeMechanicalTotal(Number(m.part_cost), Number(m.labor_cost))
    )
  }

  let nonMechanicalTotal = 0
  for (const l of sortedLabor) {
    nonMechanicalTotal = round2(nonMechanicalTotal + (Number(l.cost) || 0))
  }

  let taxPaidTotal = 0
  for (const t of input.taxRecords) {
    if (t.status === 'paid') {
      taxPaidTotal = round2(taxPaidTotal + (Number(t.amount) || 0))
    }
  }

  let insuranceTotal = 0
  for (const ins of input.insurancePolicies) {
    insuranceTotal = round2(insuranceTotal + (Number(ins.premium_amount) || 0))
  }

  let tyreResoleTotal = 0
  const sortedTyrePurchases = [...(input.tyrePurchases ?? [])].sort((a, b) =>
    (a.purchase_date ?? '').localeCompare(b.purchase_date ?? '')
  )
  for (const t of sortedTyrePurchases) {
    tyreResoleTotal = round2(tyreResoleTotal + (Number(t.purchase_amount) || 0))
  }
  const sortedTyreResoles = [...(input.tyreResoles ?? [])]
    .filter((c) => isResoleCase(c))
    .sort((a, b) => a.event_date.localeCompare(b.event_date))
  for (const r of sortedTyreResoles) {
    tyreResoleTotal = round2(tyreResoleTotal + (Number(r.amount) || 0))
  }

  let breakExpenseTotal = 0
  const sortedBreakExpenses = [...(input.breakExpenses ?? [])].sort((a, b) =>
    a.expense_date.localeCompare(b.expense_date)
  )
  for (const b of sortedBreakExpenses) {
    breakExpenseTotal = round2(breakExpenseTotal + (Number(b.amount) || 0))
  }

  const totalDeductions = round2(
    mechanicalTotal +
      nonMechanicalTotal +
      taxPaidTotal +
      insuranceTotal +
      tyreResoleTotal +
      breakExpenseTotal
  )
  const finalNetBalance = round2(wholeCollectionBalance - totalDeductions)

  dailySheetRows.push([
    'TOTAL (SHEETS)',
    '',
    '',
    '',
    sumDriverWage,
    sumConductorWage,
    sumCleanerWage,
    sumBatha,
    sumDiesel,
    sumOilGrease,
    sumTyre,
    sumSpareParts,
    sumWorkshop,
    sumStandFee,
    sumWashing,
    sumOthers,
    '',
    '',
    sumCustom,
    totalSheetExpense,
    totalCollection,
    wholeCollectionBalance,
  ])

  dailySheetRows.push([
    'LESS: MECHANICAL & MONTHLY EXPENSES',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    totalDeductions,
    0,
    -totalDeductions,
  ])

  dailySheetRows.push([
    'FINAL NET BALANCE',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    round2(totalSheetExpense + totalDeductions),
    totalCollection,
    finalNetBalance,
  ])

  const summaryRows: Array<Array<string | number>> = [
    ['Bus Monthly Financial Statement', ''],
    ['Registration No', input.bus.registration_number],
    ['Bus Name', input.bus.name ?? '-'],
    ['Route', input.bus.route ?? '-'],
    ['Month', input.yearMonth],
    ['', ''],
    ['Daily Collection Sheets', 'Amount (INR)'],
    ['Days Logged (Sheets)', sortedSheets.length],
    ['Total Collection', totalCollection],
    ['Total Daily Sheet Expenses', totalSheetExpense],
    ['Whole Collection Balance (Collection - Sheet Expenses)', wholeCollectionBalance],
    ['', ''],
    ['Monthly Deductions (Subtracted from Whole Collection Balance)', 'Amount (INR)'],
    ['Mechanical Service Done (Parts + Labor)', mechanicalTotal],
    ['Tyre Resole & Purchase Cost', tyreResoleTotal],
    ['Non-Mechanical Labor', nonMechanicalTotal],
    ['Quarterly Tax Paid in Month', taxPaidTotal],
    ['Insurance Premium Paid in Month', insuranceTotal],
    ['Break Work & Shop Expenses', breakExpenseTotal],
    ['Total Monthly Expenses Deducted', totalDeductions],
    ['', ''],
    ['Final Net Balance (Whole Collection Balance - Monthly Expenses)', finalNetBalance],
  ]

  const expensesRows: Array<Array<string | number>> = [
    ['MECHANICAL SERVICE WORKS', '', '', '', '', ''],
    ['Date', 'Part Name', 'Part Cost', 'Labor Cost', 'Total Cost', 'Notes'],
  ]

  if (sortedMech.length === 0) {
    expensesRows.push(['No mechanical work recorded in this month', '', 0, 0, 0, ''])
  } else {
    for (const m of sortedMech) {
      const part = Number(m.part_cost) || 0
      const labor = Number(m.labor_cost) || 0
      expensesRows.push([
        m.work_date,
        m.part_name,
        part,
        labor,
        computeMechanicalTotal(part, labor),
        m.notes ?? '',
      ])
    }
  }
  expensesRows.push(['Total Mechanical Service Cost', '', '', '', mechanicalTotal, ''])
  expensesRows.push(['', '', '', '', '', ''])

  expensesRows.push(['OTHER MONTHLY EXPENSES (LABOR / TAX / INSURANCE)', '', '', '', '', ''])
  expensesRows.push(['Category', 'Date', 'Description / Reference', 'Amount', 'Notes', ''])

  let hasOtherExpense = false
  for (const l of sortedLabor) {
    hasOtherExpense = true
    expensesRows.push([
      'Non-Mechanical Labor',
      l.work_date,
      l.description,
      Number(l.cost) || 0,
      l.notes ?? '',
      '',
    ])
  }
  for (const t of input.taxRecords) {
    if (t.status !== 'paid') continue
    hasOtherExpense = true
    expensesRows.push([
      'Quarterly Tax Paid',
      t.paid_date ?? t.due_date,
      `Due ${t.due_date}`,
      Number(t.amount) || 0,
      t.notes ?? '',
      '',
    ])
  }
  for (const ins of input.insurancePolicies) {
    hasOtherExpense = true
    expensesRows.push([
      'Insurance Premium',
      ins.start_date ?? ins.expiry_date,
      ins.policy_number ?? ins.provider ?? 'Insurance Policy',
      Number(ins.premium_amount) || 0,
      ins.provider ?? '',
      '',
    ])
  }
  for (const t of sortedTyrePurchases) {
    const amt = Number(t.purchase_amount) || 0
    if (amt <= 0) continue
    hasOtherExpense = true
    expensesRows.push([
      'Tyre Purchase',
      t.purchase_date ?? '',
      t.position_label,
      amt,
      t.notes ?? '',
      '',
    ])
  }
  for (const r of sortedTyreResoles) {
    const amt = Number(r.amount) || 0
    if (amt <= 0) continue
    hasOtherExpense = true
    expensesRows.push([
      'Tyre Resole',
      r.event_date,
      `Case ${r.case_number}${r.serial_number ? ` (#${r.serial_number})` : ''}`,
      amt,
      r.notes ?? '',
      '',
    ])
  }
  for (const b of sortedBreakExpenses) {
    hasOtherExpense = true
    expensesRows.push([
      'Break Work & Shop',
      b.expense_date,
      `${b.work_type} (${b.shop_name})`,
      Number(b.amount) || 0,
      b.notes ?? '',
      '',
    ])
  }
  if (!hasOtherExpense) {
    expensesRows.push(['None recorded in this month', '', '', 0, '', ''])
  }

  expensesRows.push(['', '', '', '', '', ''])
  expensesRows.push(['Whole Collection Balance', '', '', wholeCollectionBalance, '', ''])
  expensesRows.push([
    'Less: Total Mechanical & Monthly Expenses',
    '',
    '',
    -totalDeductions,
    '',
    '',
  ])
  expensesRows.push(['Final Net Balance', '', '', finalNetBalance, '', ''])

  return {
    summary: {
      daysLogged: sortedSheets.length,
      totalCollection,
      totalSheetExpense,
      wholeCollectionBalance,
      mechanicalTotal,
      nonMechanicalTotal,
      taxPaidTotal,
      insuranceTotal,
      tyreResoleTotal,
      breakExpenseTotal,
      totalDeductions,
      finalNetBalance,
    },
    summaryRows,
    dailySheetRows,
    expensesRows,
  }
}

export async function downloadMonthlyExcelReport(
  input: MonthlyExportInput
): Promise<MonthlyExportSummary> {
  const XLSX = await import('xlsx')
  const { summary, summaryRows, dailySheetRows, expensesRows } = buildMonthlyWorkbookMatrices(input)

  const wb = XLSX.utils.book_new()
  const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows)
  wsSummary['!cols'] = [{ wch: 52 }, { wch: 18 }]
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Monthly Summary')

  const wsSheets = XLSX.utils.aoa_to_sheet(dailySheetRows)
  wsSheets['!cols'] = dailySheetRows[0].map((header) => ({
    wch: Math.max(String(header).length + 3, 13),
  }))
  XLSX.utils.book_append_sheet(wb, wsSheets, 'Daily Collection Sheets')

  const wsExpenses = XLSX.utils.aoa_to_sheet(expensesRows)
  wsExpenses['!cols'] = [
    { wch: 32 },
    { wch: 24 },
    { wch: 24 },
    { wch: 14 },
    { wch: 16 },
    { wch: 24 },
  ]
  XLSX.utils.book_append_sheet(wb, wsExpenses, 'Mechanical & Expenses')

  const safeReg = input.bus.registration_number.replace(/[^A-Za-z0-9_-]/g, '')
  XLSX.writeFile(wb, `Bus_${safeReg}_${input.yearMonth}.xlsx`)
  return summary
}
