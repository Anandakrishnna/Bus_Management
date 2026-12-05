import { daysBetween } from './format'
import type { BusTyre, BusTyreCase, BusTyrePosition, TyreCaseType } from '../types/database'

export const STANDARD_TYRE_POSITIONS = [
  'Front Left',
  'Front Right',
  'Rear Left Outer',
  'Rear Left Inner',
  'Rear Right Outer',
  'Rear Right Inner',
  'Stepney / Spare',
] as const

export interface TyrePositionInterval {
  id: string | null
  positionLabel: string
  startDate: string | null
  endDate: string | null
  durationDays: number | null
  isCurrent: boolean
  notes: string | null
}

export interface TyrePositionDurationSummary {
  positionLabel: string
  totalDays: number
  stintsCount: number
  isCurrent: boolean
  sharePercent: number
}

export interface TyrePositionHistorySummary {
  currentPositionDays: number | null
  intervals: TyrePositionInterval[]
  durationsByPosition: TyrePositionDurationSummary[]
}

export interface TyreLifecycleStage {
  id: string | null
  caseNumber: number
  caseType: TyreCaseType
  stageLabel: string
  eventDate: string | null
  amount: number
  durationDays: number | null
  isActiveStage: boolean
  serialNumber: string | null
  notes: string | null
}

export interface TyreLifecycleSummary {
  startDate: string | null
  totalAgeDays: number | null
  currentStageDays: number | null
  resoleCount: number
  lastResoleDate: string | null
  purchaseCost: number
  resoleCostTotal: number
  totalLifecycleCost: number
  stages: TyreLifecycleStage[]
}

function round2(n: number): number {
  return Math.round((Number.isFinite(n) ? n : 0) * 100) / 100
}

export function isResoleCase(c: Pick<BusTyreCase, 'case_number' | 'case_type'>): boolean {
  return c.case_type === 'resole' || c.case_number > 1
}

export function getOrdinalResoleLabel(resoleIndex: number): string {
  const n = Math.max(1, Math.floor(resoleIndex))
  const mod100 = n % 100
  if (mod100 >= 11 && mod100 <= 13) return `${n}th Resole`
  switch (n % 10) {
    case 1:
      return `${n}st Resole`
    case 2:
      return `${n}nd Resole`
    case 3:
      return `${n}rd Resole`
    default:
      return `${n}th Resole`
  }
}

export function formatTyreDuration(days: number | null): string {
  if (days === null || !Number.isFinite(days)) return '—'
  const safe = Math.max(0, Math.round(days))
  if (safe < 30) return `${safe}d`
  if (safe < 365) {
    const months = Math.floor(safe / 30)
    const remDays = safe % 30
    return remDays > 0 ? `${months}m ${remDays}d` : `${months}m`
  }
  const years = Math.floor(safe / 365)
  const months = Math.floor((safe % 365) / 30)
  return months > 0 ? `${years}y ${months}m` : `${years}y`
}

export function computeTyreLifecycle(
  tyre: Pick<BusTyre, 'purchase_date' | 'purchase_amount' | 'case_number' | 'serial_number' | 'notes'>,
  cases: BusTyreCase[],
  todayIST: string
): TyreLifecycleSummary {
  const sortedCases = [...cases].sort(
    (a, b) => a.case_number - b.case_number || a.event_date.localeCompare(b.event_date)
  )

  const purchaseCost = round2(Number(tyre.purchase_amount) || 0)
  const resoleCases = sortedCases.filter((c) => isResoleCase(c))
  const resoleCount =
    resoleCases.length > 0 ? resoleCases.length : Math.max(0, tyre.case_number - 1)
  const resoleCostTotal = round2(
    resoleCases.reduce((sum, c) => sum + (Number(c.amount) || 0), 0)
  )
  const totalLifecycleCost = round2(purchaseCost + resoleCostTotal)

  const stages: TyreLifecycleStage[] = []
  if (sortedCases.length === 0) {
    const startDate = tyre.purchase_date ?? null
    const age = startDate ? Math.max(0, daysBetween(startDate, todayIST)) : null
    stages.push({
      id: null,
      caseNumber: tyre.case_number,
      caseType: tyre.case_number > 1 ? 'resole' : 'initial',
      stageLabel:
        tyre.case_number > 1 ? getOrdinalResoleLabel(tyre.case_number - 1) : 'Original Fitment',
      eventDate: startDate,
      amount: purchaseCost,
      durationDays: age,
      isActiveStage: true,
      serialNumber: tyre.serial_number,
      notes: tyre.notes,
    })
  } else {
    let resoleCounter = 0
    for (let i = 0; i < sortedCases.length; i += 1) {
      const curr = sortedCases[i]
      const next = sortedCases[i + 1]
      const resole = isResoleCase(curr)
      if (resole) resoleCounter += 1

      const endIso = next?.event_date || todayIST
      const durationDays = curr.event_date
        ? Math.max(0, daysBetween(curr.event_date, endIso))
        : null

      const stageAmount = resole
        ? round2(Number(curr.amount) || 0)
        : round2(Number(curr.amount) || purchaseCost)

      stages.push({
        id: curr.id,
        caseNumber: curr.case_number,
        caseType: resole ? 'resole' : 'initial',
        stageLabel: resole ? getOrdinalResoleLabel(resoleCounter) : 'Original Fitment',
        eventDate: curr.event_date,
        amount: stageAmount,
        durationDays,
        isActiveStage: i === sortedCases.length - 1,
        serialNumber: curr.serial_number,
        notes: curr.notes,
      })
    }
  }

  const startDate = tyre.purchase_date ?? stages[0]?.eventDate ?? null
  const totalAgeDays = startDate ? Math.max(0, daysBetween(startDate, todayIST)) : null
  const latestStage = stages[stages.length - 1]
  const currentStageDays = latestStage?.eventDate
    ? Math.max(0, daysBetween(latestStage.eventDate, todayIST))
    : null
  const lastResole = resoleCases[resoleCases.length - 1]

  return {
    startDate,
    totalAgeDays,
    currentStageDays,
    resoleCount,
    lastResoleDate: lastResole?.event_date ?? null,
    purchaseCost,
    resoleCostTotal,
    totalLifecycleCost,
    stages,
  }
}

export function computeTyrePositionHistory(
  tyre: Pick<BusTyre, 'position_label' | 'purchase_date' | 'created_at'>,
  positions: BusTyrePosition[],
  todayIST: string
): TyrePositionHistorySummary {
  const sorted = [...positions].sort(
    (a, b) => a.changed_date.localeCompare(b.changed_date) || a.created_at.localeCompare(b.created_at)
  )

  const intervals: TyrePositionInterval[] = []
  if (sorted.length === 0) {
    const fallbackStart = tyre.purchase_date ?? (tyre.created_at ? tyre.created_at.slice(0, 10) : null)
    const durationDays =
      fallbackStart && /^\d{4}-\d{2}-\d{2}$/.test(fallbackStart)
        ? Math.max(0, daysBetween(fallbackStart, todayIST))
        : null
    intervals.push({
      id: null,
      positionLabel: tyre.position_label,
      startDate: fallbackStart && /^\d{4}-\d{2}-\d{2}$/.test(fallbackStart) ? fallbackStart : null,
      endDate: null,
      durationDays,
      isCurrent: true,
      notes: null,
    })
  } else {
    for (let i = 0; i < sorted.length; i += 1) {
      const curr = sorted[i]
      const next = sorted[i + 1]
      const isCurrent = i === sorted.length - 1
      const endIso = next?.changed_date || todayIST
      const durationDays = curr.changed_date
        ? Math.max(0, daysBetween(curr.changed_date, endIso))
        : null

      intervals.push({
        id: curr.id,
        positionLabel: curr.position_label,
        startDate: curr.changed_date,
        endDate: next ? next.changed_date : null,
        durationDays,
        isCurrent,
        notes: curr.notes,
      })
    }
  }

  const byPosition = new Map<
    string,
    { positionLabel: string; totalDays: number; stintsCount: number; isCurrent: boolean }
  >()
  let grandTotalDays = 0

  for (const iv of intervals) {
    const clean = iv.positionLabel.trim() || 'Unknown'
    const key = clean.toLowerCase()
    const days = iv.durationDays ?? 0
    grandTotalDays += days

    const existing = byPosition.get(key)
    if (existing) {
      existing.totalDays += days
      existing.stintsCount += 1
      if (iv.isCurrent) {
        existing.isCurrent = true
        existing.positionLabel = clean
      }
    } else {
      byPosition.set(key, {
        positionLabel: clean,
        totalDays: days,
        stintsCount: 1,
        isCurrent: iv.isCurrent,
      })
    }
  }

  const durationsByPosition: TyrePositionDurationSummary[] = Array.from(byPosition.values())
    .map((entry) => ({
      ...entry,
      sharePercent:
        grandTotalDays > 0 ? Math.round((entry.totalDays / grandTotalDays) * 100) : entry.isCurrent ? 100 : 0,
    }))
    .sort((a, b) => Number(b.isCurrent) - Number(a.isCurrent) || b.totalDays - a.totalDays)

  const latest = intervals[intervals.length - 1]
  return {
    currentPositionDays: latest?.durationDays ?? null,
    intervals,
    durationsByPosition,
  }
}
