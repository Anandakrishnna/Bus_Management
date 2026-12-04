import { daysBetween } from './format'
import type { BusInsurance, BusTaxRecord } from '../types/database'

/**
 * Kerala private bus quarterly tax due dates: Feb 14, May 14, Aug 14, Nov 14.
 */
export function getQuarterlyTaxDatesForYear(year: number): string[] {
  return [`${year}-02-14`, `${year}-05-14`, `${year}-08-14`, `${year}-11-14`]
}

export function getNextTaxGenerationYear(
  existingDueDates: string[],
  currentYearIST: number
): number {
  const currentSet = new Set(existingDueDates)
  const currentYearDates = getQuarterlyTaxDatesForYear(currentYearIST)
  if (currentYearDates.some((d) => !currentSet.has(d))) {
    return currentYearIST
  }

  let maxYear = currentYearIST
  for (const d of existingDueDates) {
    const yr = Number(d.slice(0, 4))
    if (Number.isFinite(yr) && yr > maxYear) {
      maxYear = yr
    }
  }
  return maxYear + 1
}

export type TaxBadgeStatus = 'paid' | 'overdue' | 'due_soon' | 'upcoming'

export function classifyTaxStatus(
  record: Pick<BusTaxRecord, 'due_date' | 'status'>,
  todayIST: string
): { badge: TaxBadgeStatus; daysDiff: number } {
  const daysDiff = daysBetween(todayIST, record.due_date)
  if (record.status === 'paid') {
    return { badge: 'paid', daysDiff }
  }
  if (daysDiff < 0) {
    return { badge: 'overdue', daysDiff }
  }
  if (daysDiff <= 30) {
    return { badge: 'due_soon', daysDiff }
  }
  return { badge: 'upcoming', daysDiff }
}

export type InsuranceStatus = 'expired' | 'expiring_soon' | 'active'

export function classifyInsuranceStatus(
  expiryDate: string,
  todayIST: string
): { status: InsuranceStatus; daysRemaining: number } {
  const daysRemaining = daysBetween(todayIST, expiryDate)
  if (daysRemaining < 0) {
    return { status: 'expired', daysRemaining }
  }
  if (daysRemaining <= 30) {
    return { status: 'expiring_soon', daysRemaining }
  }
  return { status: 'active', daysRemaining }
}

export function getCurrentInsurancePolicy<T extends Pick<BusInsurance, 'expiry_date'>>(
  policies: T[]
): T | null {
  if (policies.length === 0) return null
  return [...policies].sort((a, b) => b.expiry_date.localeCompare(a.expiry_date))[0]
}

export function computeMechanicalTotal(partCost: number, laborCost: number): number {
  const part = Number.isFinite(partCost) ? partCost : 0
  const labor = Number.isFinite(laborCost) ? laborCost : 0
  return Math.round((part + labor) * 100) / 100
}
