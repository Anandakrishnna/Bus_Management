import { getMonthDateBounds } from './format'
import type { DailySheetComputed } from '../types/database'

export type CalendarDayStatus =
  | 'marked'
  | 'not_run'
  | 'unmarked'
  | 'today_pending'
  | 'upcoming'

export interface CalendarDayCell {
  dateIso: string
  dayNumber: number
  status: CalendarDayStatus
  sheet: DailySheetComputed | null
}

export interface MonthCalendarSummary {
  yearMonth: string
  daysInMonth: number
  /** 0 = Sunday .. 6 = Saturday for the 1st day of the month */
  firstWeekday: number
  isMonthEnded: boolean
  markedDays: number
  notRunDays: number
  unmarkedPastDays: number
  days: CalendarDayCell[]
}

export function formatMonthHeading(yearMonth: string): string {
  const [yStr, mStr] = yearMonth.split('-')
  const year = Number(yStr)
  const month = Number(mStr)
  if (!Number.isFinite(year) || !Number.isFinite(month) || month < 1 || month > 12) {
    return yearMonth
  }
  return new Intl.DateTimeFormat('en-IN', {
    month: 'long',
    year: 'numeric',
  }).format(new Date(year, month - 1, 1))
}

export function shiftYearMonth(yearMonth: string, deltaMonths: number): string {
  const [yStr, mStr] = yearMonth.split('-')
  const d = new Date(Number(yStr), Number(mStr) - 1 + deltaMonths, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

/**
 * Builds calendar day cells and run/not-run summary counts for a YYYY-MM month.
 * After a month ends (all days strictly before `todayIso`, or `end < todayIso`),
 * any day without a logged collection sheet is classified as `not_run` ("Bus Did Not Run").
 */
export function buildMonthCalendar(
  yearMonth: string,
  sheets: DailySheetComputed[],
  todayIso: string
): MonthCalendarSummary {
  const [yStr, mStr] = yearMonth.split('-')
  const year = Number(yStr)
  const month = Number(mStr)
  const daysInMonth = new Date(year, month, 0).getDate()
  const firstWeekday = new Date(year, month - 1, 1).getDay()
  const { end } = getMonthDateBounds(yearMonth)
  const isMonthEnded = end < todayIso

  const sheetByDate = new Map<string, DailySheetComputed>()
  for (const sheet of sheets) {
    if (sheet.sheet_date.slice(0, 7) === yearMonth) {
      sheetByDate.set(sheet.sheet_date, sheet)
    }
  }

  let markedDays = 0
  let notRunDays = 0
  let unmarkedPastDays = 0
  const days: CalendarDayCell[] = []

  for (let day = 1; day <= daysInMonth; day++) {
    const dateIso = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
    const sheet = sheetByDate.get(dateIso) ?? null

    let status: CalendarDayStatus
    if (sheet) {
      status = 'marked'
      markedDays += 1
    } else if (isMonthEnded) {
      status = 'not_run'
      notRunDays += 1
    } else if (dateIso < todayIso) {
      status = 'unmarked'
      unmarkedPastDays += 1
    } else if (dateIso === todayIso) {
      status = 'today_pending'
    } else {
      status = 'upcoming'
    }

    days.push({
      dateIso,
      dayNumber: day,
      status,
      sheet,
    })
  }

  return {
    yearMonth,
    daysInMonth,
    firstWeekday,
    isMonthEnded,
    markedDays,
    notRunDays,
    unmarkedPastDays,
    days,
  }
}
