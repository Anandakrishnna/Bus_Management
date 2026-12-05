import type { ReactNode } from 'react'
import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react'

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
      ? 'text-[#4d5d40]'
      : tone === 'negative'
        ? 'text-[#9a4d32]'
        : tone === 'warning'
          ? 'text-[#87472e]'
          : 'text-[#252923]'

  return (
    <div className="bg-[#f7f4ec] border border-[#c9c7b9] p-4">
      <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#62655c]">
        {label}
      </p>
      <p className={`font-editorial text-2xl sm:text-[28px] font-normal leading-tight tabular-nums mt-1.5 ${toneColor}`}>
        {value}
      </p>
      {subtext && <p className="text-[11px] text-[#62655c] mt-1.5">{subtext}</p>}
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
          ? 'border-slate-200 bg-slate-100 text-slate-800'
          : 'border-amber-300 bg-amber-50 text-amber-900'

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
      className={`rounded-md border px-3.5 py-2.5 text-xs flex items-start justify-between gap-3 ${styles}`}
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
    <div className="bg-white border border-dashed border-slate-300 rounded-lg p-8 sm:p-10 text-center">
      <div className="mx-auto mb-3 flex justify-center text-slate-400">{icon}</div>
      <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
      <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">{description}</p>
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
      className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
      onClick={onCancel}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-sm bg-white border border-slate-200 rounded-lg p-5 shadow-lg space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div>
          <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
          <p className="text-xs text-slate-600 mt-1">{description}</p>
        </div>
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className={`rounded-md px-3.5 py-1.5 text-xs font-medium text-white disabled:opacity-50 cursor-pointer ${
              destructive ? 'bg-red-600 hover:bg-red-700' : 'bg-slate-900 hover:bg-slate-800'
            }`}
          >
            {busy ? 'Working…' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}
