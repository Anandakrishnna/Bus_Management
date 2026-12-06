import type { DailySheetComputed, DailySheetCustomField } from '../types/database'

export interface MonthlyPeakSheets {
  highestCollection: DailySheetComputed | null
  highestBalance: DailySheetComputed | null
}

export interface SheetExpenseDetailItem {
  label: string
  amount: number
  note?: string | null
}

function compareDesc(a: number, b: number): number {
  return b - a
}

export function findMonthlyPeakSheets(sheets: DailySheetComputed[]): MonthlyPeakSheets {
  if (sheets.length === 0) {
    return { highestCollection: null, highestBalance: null }
  }

  let highestCollection = sheets[0]
  let highestBalance = sheets[0]

  for (let i = 1; i < sheets.length; i += 1) {
    const candidate = sheets[i]

    const collCmp = compareDesc(
      Number(highestCollection.collection) || 0,
      Number(candidate.collection) || 0
    )
    if (
      collCmp > 0 ||
      (collCmp === 0 &&
        ((Number(candidate.balance) || 0) > (Number(highestCollection.balance) || 0) ||
          ((Number(candidate.balance) || 0) === (Number(highestCollection.balance) || 0) &&
            candidate.sheet_date > highestCollection.sheet_date)))
    ) {
      highestCollection = candidate
    }

    const balCmp = compareDesc(
      Number(highestBalance.balance) || 0,
      Number(candidate.balance) || 0
    )
    if (
      balCmp > 0 ||
      (balCmp === 0 &&
        ((Number(candidate.collection) || 0) > (Number(highestBalance.collection) || 0) ||
          ((Number(candidate.collection) || 0) === (Number(highestBalance.collection) || 0) &&
            candidate.sheet_date > highestBalance.sheet_date)))
    ) {
      highestBalance = candidate
    }
  }

  return { highestCollection, highestBalance }
}

export function getSheetAllExpenseDetails(
  sheet: DailySheetComputed,
  customFields: DailySheetCustomField[] = []
): SheetExpenseDetailItem[] {
  const fixed: SheetExpenseDetailItem[] = [
    { label: 'Driver Wage', amount: Number(sheet.driver_wage) || 0 },
    { label: 'Conductor Wage', amount: Number(sheet.conductor_wage) || 0 },
    { label: 'Cleaner Wage', amount: Number(sheet.cleaner_wage) || 0 },
    { label: 'Diesel', amount: Number(sheet.diesel) || 0 },
    { label: 'Oil / Grease', amount: Number(sheet.oil_grease) || 0 },
    { label: 'Tyre', amount: Number(sheet.tyre) || 0 },
    { label: 'Spare Parts', amount: Number(sheet.spare_parts) || 0 },
    { label: 'Workshop', amount: Number(sheet.workshop) || 0 },
    { label: 'Stand Fee', amount: Number(sheet.stand_fee) || 0 },
    { label: 'Washing', amount: Number(sheet.washing) || 0 },
    {
      label: 'Others',
      amount: Number(sheet.others_amount) || 0,
      note: sheet.others_note,
    },
  ]

  const extra: SheetExpenseDetailItem[] = customFields.map((cf) => ({
    label: cf.label,
    amount: Number(cf.amount) || 0,
  }))

  return [...fixed, ...extra]
}
