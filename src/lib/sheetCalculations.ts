import type { DailySheetCustomField } from '../types/database'

export interface SheetAmountsInput {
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
  collection: number
}

export interface SheetComputedTotals {
  batha: number
  customTotal: number
  expense: number
  balance: number
}

export interface SheetWarning {
  code: 'stand_fee' | 'negative_balance'
  message: string
}

function roundCurrency(value: number): number {
  return Math.round((Number.isFinite(value) ? value : 0) * 100) / 100
}

export function parseAmount(raw: string | number | null | undefined): number {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0
  if (!raw) return 0
  const parsed = Number.parseFloat(String(raw).trim())
  return Number.isFinite(parsed) ? parsed : 0
}

export function computeSheetTotals(
  amounts: SheetAmountsInput,
  customFields: Pick<DailySheetCustomField, 'amount'>[] = []
): SheetComputedTotals {
  const batha = roundCurrency(
    parseAmount(amounts.driver_wage) +
      parseAmount(amounts.conductor_wage) +
      parseAmount(amounts.cleaner_wage)
  )

  const customTotal = roundCurrency(
    customFields.reduce((sum, item) => sum + parseAmount(item.amount), 0)
  )

  const expense = roundCurrency(
    batha +
      parseAmount(amounts.diesel) +
      parseAmount(amounts.oil_grease) +
      parseAmount(amounts.tyre) +
      parseAmount(amounts.spare_parts) +
      parseAmount(amounts.workshop) +
      parseAmount(amounts.stand_fee) +
      parseAmount(amounts.washing) +
      parseAmount(amounts.others_amount) +
      customTotal
  )

  const balance = roundCurrency(parseAmount(amounts.collection) - expense)

  return { batha, customTotal, expense, balance }
}

export function getSheetWarnings(standFee: number, balance: number): SheetWarning[] {
  const warnings: SheetWarning[] = []
  const cleanStandFee = parseAmount(standFee)

  if (cleanStandFee !== 55) {
    warnings.push({
      code: 'stand_fee',
      message: `Stand Fee is ₹${cleanStandFee} (standard Kerala stand fee is ₹55).`,
    })
  }

  if (balance < 0) {
    warnings.push({
      code: 'negative_balance',
      message: `Negative balance (-₹${Math.abs(balance).toLocaleString('en-IN')}) — total expenses exceed collection.`,
    })
  }

  return warnings
}
