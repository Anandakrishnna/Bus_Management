const inrFormatter = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
})

export function formatINR(value: number): string {
  const num = Number.isFinite(value) ? value : 0
  const absFormatted = inrFormatter.format(Math.abs(num))
  return num < 0 ? `-₹${absFormatted}` : `₹${absFormatted}`
}

/**
 * Returns YYYY-MM-DD in Asia/Kolkata (IST) timezone.
 */
export function getTodayIST(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
}

/**
 * Returns YYYY-MM in Asia/Kolkata (IST) timezone.
 */
export function getCurrentMonthIST(now: Date = new Date()): string {
  return getTodayIST(now).slice(0, 7)
}

/**
 * Returns { start, end } (YYYY-MM-DD inclusive) for a YYYY-MM month string.
 */
export function getMonthDateBounds(yearMonth: string): { start: string; end: string } {
  const [yStr, mStr] = yearMonth.split('-')
  const year = Number(yStr)
  const month = Number(mStr)
  const lastDay = new Date(year, month, 0).getDate()
  const paddedMonth = String(month).padStart(2, '0')
  return {
    start: `${year}-${paddedMonth}-01`,
    end: `${year}-${paddedMonth}-${String(lastDay).padStart(2, '0')}`,
  }
}

export function isDateInCurrentISTMonth(dateStr: string, now: Date = new Date()): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false
  return dateStr.slice(0, 7) === getCurrentMonthIST(now)
}

export function formatDisplayDate(dateStr: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr
  const [y, m, d] = dateStr.split('-').map(Number)
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date(y, m - 1, d))
}

/**
 * Signed day difference (toIso - fromIso) in whole calendar days.
 */
export function daysBetween(fromIso: string, toIso: string): number {
  const [fy, fm, fd] = fromIso.split('-').map(Number)
  const [ty, tm, td] = toIso.split('-').map(Number)
  return Math.round(
    (Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / (1000 * 60 * 60 * 24)
  )
}
