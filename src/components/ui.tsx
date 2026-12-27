import type { ReactNode } from 'react'
import { AlertTriangle, CheckCircle2, ChevronDown, Info, XCircle } from 'lucide-react'

export function StatCard({
  label,
  value,
  subtext,
  tone = 'neutral',
}: {
  label: string
  value: string | number
  subtext?: string
  tone?: 'neutral' | 'positive' | 'negative' | 'warning'
}) {
  const toneColor =
    tone === 'positive'
      ? 'text-[#047857]'
      : tone === 'negative'
        ? 'text-[#b91c1c]'
        : tone === 'warning'
          ? 'text-[#9f6d0d]'
          : 'text-[#0d2621]'

  return (
    <div className="bg-white border border-[#e2e9e6] rounded-xl p-4 shadow-[0_1px_2px_rgba(13,38,33,0.03)]">
      <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#60746d]">
        {label}
      </p>
      <p className={`text-2xl font-bold leading-tight tabular-nums mt-1.5 ${toneColor}`}>
        {value}
      </p>
      {subtext && <p className="text-xs text-[#60746d] mt-1">{subtext}</p>}
    </div>
  )
}

export function WarningBanner({
  tone = 'warning',
  title,
  children,
  action,
}: {
  tone?: 'warning' | 'error' | 'success' | 'info'
  title?: string
  children: ReactNode
  action?: ReactNode
}) {
  const styles =
    tone === 'error'
      ? 'border-red-200 bg-red-50 text-red-800'
      : tone === 'success'
        ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
        : tone === 'info'
          ? 'border-[#d5e0dc] bg-[#ebf1ee] text-[#0d2621]'
          : 'border-amber-200 bg-amber-50 text-amber-900'

  const Icon =
    tone === 'error'
      ? XCircle
      : tone === 'success'
        ? CheckCircle2
        : tone === 'info'
          ? Info
          : AlertTriangle

  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={`rounded-xl border px-4 py-3 text-xs flex items-start justify-between gap-3 ${styles}`}
    >
      <div className="flex items-start gap-2.5">
        <Icon className="h-4 w-4 shrink-0 mt-0.5" />
        <div>
          {title && <p className="font-semibold mb-0.5">{title}</p>}
          <div>{children}</div>
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  )
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: ReactNode
  title: string
  description: string
  action?: ReactNode
}) {
  return (
    <div className="bg-white border border-dashed border-[#cbd6d1] rounded-xl p-8 sm:p-10 text-center">
      <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-[#ebf1ee] text-[#0d2621]">
        {icon}
      </div>
      <h2 className="text-sm font-semibold text-[#0d2621]">{title}</h2>
      <p className="text-xs text-[#60746d] mt-1 max-w-md mx-auto">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export function ConfirmModal({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  destructive = false,
  busy = false,
  onConfirm,
  onCancel,
}: {
  open: boolean
  title: string
  description: string
  confirmLabel?: string
  destructive?: boolean
  busy?: boolean
  onConfirm: () => void
  onCancel: () => void
}) {
  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0d2621]/50 backdrop-blur-[1px] flex items-center justify-center p-4"
      onClick={onCancel}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-sm bg-white border border-[#e2e9e6] rounded-xl p-5 shadow-xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div>
          <h3 className="text-sm font-semibold text-[#0d2621]">{title}</h3>
          <p className="text-xs text-[#60746d] mt-1">{description}</p>
        </div>
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="rounded-lg border border-[#cbd6d1] px-3 py-1.5 text-xs font-medium text-[#29423a] hover:bg-[#f4f7f6] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-medium text-white disabled:opacity-50 cursor-pointer ${
              destructive ? 'bg-red-600 hover:bg-red-700' : 'bg-[#0d2621] hover:bg-[#163830]'
            }`}
          >
            {busy ? 'Working…' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}

const MONTH_NAMES_FULL = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

const MONTH_NAMES_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
]

export function MonthYearSelect({
  value,
  onChange,
  max,
  minYear = 2018,
  compact = false,
  id,
  ariaLabel = 'Month and year',
}: {
  value: string
  onChange: (nextYearMonth: string) => void
  max?: string
  minYear?: number
  compact?: boolean
  id?: string
  ariaLabel?: string
}) {
  const fallbackYear = new Date().getFullYear()
  const [rawYear, rawMonth] = (value || `${fallbackYear}-01`).split('-')
  const selectedYear = Number.parseInt(rawYear, 10) || fallbackYear
  const selectedMonth = Number.parseInt(rawMonth, 10) || 1

  const maxParts = max ? max.split('-').map((n) => Number.parseInt(n, 10)) : null
  const maxYear = maxParts && Number.isFinite(maxParts[0]) ? maxParts[0] : fallbackYear + 1
  const maxMonth = maxParts && Number.isFinite(maxParts[1]) ? maxParts[1] : 12

  const startYear = Math.min(minYear, selectedYear)
  const endYear = Math.max(maxYear, selectedYear)
  const years: number[] = []
  for (let y = endYear; y >= startYear; y -= 1) {
    years.push(y)
  }

  const monthLabels = compact ? MONTH_NAMES_SHORT : MONTH_NAMES_FULL

  const handleMonthChange = (nextMonth: number) => {
    const clampedMonth =
      max && selectedYear === maxYear ? Math.min(nextMonth, maxMonth) : nextMonth
    onChange(`${selectedYear}-${String(clampedMonth).padStart(2, '0')}`)
  }

  const handleYearChange = (nextYear: number) => {
    const clampedMonth =
      max && nextYear === maxYear ? Math.min(selectedMonth, maxMonth) : selectedMonth
    onChange(`${nextYear}-${String(clampedMonth).padStart(2, '0')}`)
  }

  const wrapperClass = compact
    ? 'inline-flex items-center divide-x divide-[#cbd6d1]'
    : 'inline-flex items-center rounded-xl border border-[#cbd6d1] bg-white shadow-[0_1px_2px_rgba(13,38,33,0.04)] divide-x divide-[#e2e9e6] overflow-hidden'

  const yearSelectClass = compact
    ? 'appearance-none bg-transparent py-1 pl-2 pr-5 text-xs font-bold tabular-nums text-[#0d2621] hover:bg-[#e2e9e6]/60 focus:outline-none cursor-pointer'
    : 'appearance-none bg-[#f4f7f6]/70 py-2 pl-3 pr-7 text-xs sm:text-[13px] font-bold tabular-nums text-[#0d2621] hover:bg-[#ebf1ee] focus:bg-[#ebf1ee] focus:outline-none cursor-pointer'

  const monthSelectClass = compact
    ? 'appearance-none bg-transparent py-1 pl-2 pr-6 text-xs font-semibold text-[#0d2621] hover:bg-[#e2e9e6]/60 focus:outline-none cursor-pointer'
    : 'appearance-none bg-white py-2 pl-3 pr-8 text-xs sm:text-[13px] font-semibold text-[#0d2621] hover:bg-[#f4f7f6] focus:bg-[#f4f7f6] focus:outline-none cursor-pointer'

  const chevronClass = compact
    ? 'pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 h-3 w-3 text-[#60746d]'
    : 'pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#60746d]'

  return (
    <div className={wrapperClass}>
      {/* Year first on the left */}
      <div className="relative flex items-center">
        <select
          id={id}
          aria-label={`${ariaLabel} year`}
          value={selectedYear}
          onChange={(e) => handleYearChange(Number.parseInt(e.target.value, 10))}
          className={yearSelectClass}
        >
          {years.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>
        <ChevronDown className={chevronClass} aria-hidden="true" />
      </div>

      {/* Month next to it on the right */}
      <div className="relative flex items-center">
        <select
          aria-label={`${ariaLabel} month`}
          value={selectedMonth}
          onChange={(e) => handleMonthChange(Number.parseInt(e.target.value, 10))}
          className={monthSelectClass}
        >
          {monthLabels.map((label, idx) => {
            const m = idx + 1
            const disabled = Boolean(max && selectedYear === maxYear && m > maxMonth)
            return (
              <option key={m} value={m} disabled={disabled}>
                {label}
              </option>
            )
          })}
        </select>
        <ChevronDown className={chevronClass} aria-hidden="true" />
      </div>
    </div>
  )
}
