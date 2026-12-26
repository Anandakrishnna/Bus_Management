import { Link } from 'react-router-dom'
import { Check, ChevronLeft, ChevronRight } from 'lucide-react'
import type { DailySheetComputed } from '../types/database'
import { formatINR, getTodayIST } from '../lib/format'
import {
  buildMonthCalendar,
  formatMonthHeading,
  shiftYearMonth,
  type CalendarDayCell,
} from '../lib/sheetCalendar'

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export function MonthlySheetCalendar({
  busId,
  yearMonth,
  sheets,
  canSwitchMonth = true,
  onChangeMonth,
  showBalance = true,
}: {
  busId: string
  yearMonth: string
  sheets: DailySheetComputed[]
  canSwitchMonth?: boolean
  onChangeMonth?: (nextMonth: string) => void
  showBalance?: boolean
}) {
  const todayIso = getTodayIST()
  const currentMonthIso = todayIso.slice(0, 7)
  const summary = buildMonthCalendar(yearMonth, sheets, todayIso)
  const leadingBlanks = Array.from({ length: summary.firstWeekday }, (_, idx) => idx)
  const canGoNext = canSwitchMonth && yearMonth < currentMonthIso

  const renderCellContent = (cell: CalendarDayCell) => {
    const isToday = cell.dateIso === todayIso
    const baseBox = `min-h-[42px] sm:min-h-[46px] p-1.5 rounded-lg border flex flex-col justify-between transition-colors ${
      isToday ? 'ring-2 ring-inset ring-[#0d2621]' : ''
    }`

    if (cell.status === 'marked' && cell.sheet) {
      return (
        <Link
          key={cell.dateIso}
          to={`/buses/${busId}/sheets/${cell.sheet.id}`}
          aria-label={`${cell.dateIso}: Collection marked`}
          title={`${cell.dateIso}: Marked (${formatINR(Number(cell.sheet.balance))})`}
          className={`${baseBox} bg-[#ecfdf5] border-[#a7f3d0] hover:border-[#059669] text-[#0d2621]`}
        >
          <div className="flex items-center justify-between gap-0.5">
            <span className="text-xs sm:text-sm font-semibold leading-none tabular-nums">
              {cell.dayNumber}
            </span>
            <Check className="h-3 w-3 text-[#047857] shrink-0" aria-hidden="true" />
          </div>
          {showBalance ? (
            <p className="text-[10px] font-medium tabular-nums text-[#065f46] truncate leading-none">
              {formatINR(Number(cell.sheet.balance))}
            </p>
          ) : (
            <p className="text-[9px] font-semibold uppercase tracking-[0.04em] text-[#047857] truncate leading-none">
              Marked
            </p>
          )}
        </Link>
      )
    }

    if (cell.status === 'not_run') {
      return (
        <Link
          key={cell.dateIso}
          to={`/buses/${busId}/sheets/new?date=${cell.dateIso}`}
          aria-label={`${cell.dateIso}: Bus did not run`}
          title="No collection marked before month end — Bus did not run (click to log if needed)"
          className={`${baseBox} bg-[#fef2f2] border-[#fecaca] hover:border-[#dc2626] text-[#991b1b]`}
        >
          <span className="text-xs sm:text-sm font-semibold leading-none tabular-nums">
            {cell.dayNumber}
          </span>
          <p className="text-[9px] font-semibold uppercase tracking-[0.03em] text-[#b91c1c] truncate leading-none">
            No run
          </p>
        </Link>
      )
    }

    if (cell.status === 'unmarked' || cell.status === 'today_pending') {
      return (
        <Link
          key={cell.dateIso}
          to={`/buses/${busId}/sheets/new?date=${cell.dateIso}`}
          aria-label={`${cell.dateIso}: Collection not marked`}
          title={
            cell.status === 'today_pending'
              ? 'Today — click to enter sheet'
              : 'Not marked — click to enter sheet'
          }
          className={`${baseBox} bg-white border-[#e2e9e6] hover:border-[#0d2621] text-[#0d2621]`}
        >
          <div className="flex items-center justify-between gap-0.5">
            <span className="text-xs sm:text-sm font-semibold leading-none tabular-nums">
              {cell.dayNumber}
            </span>
            <span
              aria-hidden="true"
              className={`h-1.5 w-1.5 rounded-full ${
                cell.status === 'today_pending' ? 'bg-[#0d2621]' : 'bg-[#dfb032]'
              }`}
            />
          </div>
          <p className="text-[9px] font-medium text-[#60746d] truncate leading-none">
            {cell.status === 'today_pending' ? 'Today' : 'Unmarked'}
          </p>
        </Link>
      )
    }

    return (
      <div
        key={cell.dateIso}
        aria-label={`${cell.dateIso}: Upcoming`}
        className={`${baseBox} bg-[#f4f7f6] border-[#e2e9e6] text-[#8ca099] opacity-70`}
      >
        <span className="text-xs sm:text-sm font-medium leading-none tabular-nums">
          {cell.dayNumber}
        </span>
      </div>
    )
  }

  return (
    <div className="bg-white border border-[#e2e9e6] rounded-xl p-4 sm:p-5 space-y-3.5 shadow-[0_1px_2px_rgba(13,38,33,0.03)] w-full">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 border-b border-[#e2e9e6] pb-3">
        <div>
          <p className="eyebrow">Daily Collection Calendar</p>
          <h2 className="text-lg font-bold text-[#0d2621] tracking-tight">
            {formatMonthHeading(yearMonth)}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-medium px-2.5 py-1 rounded-full border border-[#a7f3d0] bg-[#ecfdf5] text-[#065f46] tabular-nums">
            {summary.markedDays} Marked
          </span>
          {summary.isMonthEnded ? (
            <span className="text-[11px] font-medium px-2.5 py-1 rounded-full border border-[#fecaca] bg-[#fef2f2] text-[#b91c1c] tabular-nums">
              {summary.notRunDays} Bus Did Not Run
            </span>
          ) : (
            <span className="text-[11px] font-medium px-2.5 py-1 rounded-full border border-[#e2e9e6] bg-[#f4f7f6] text-[#60746d] tabular-nums">
              {summary.unmarkedPastDays} Unmarked Past
            </span>
          )}

          {canSwitchMonth && onChangeMonth && (
            <div className="inline-flex items-center rounded-lg border border-[#cbd6d1] bg-[#f4f7f6]">
              <button
                type="button"
                aria-label="Previous month"
                onClick={() => onChangeMonth(shiftYearMonth(yearMonth, -1))}
                className="p-1.5 text-[#0d2621] hover:bg-[#e2e9e6] rounded-l-lg cursor-pointer"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <input
                type="month"
                value={yearMonth}
                max={currentMonthIso}
                aria-label="Calendar month"
                onChange={(e) => {
                  if (e.target.value) onChangeMonth(e.target.value)
                }}
                className="bg-transparent px-2 py-1 text-xs font-medium text-[#0d2621] focus:outline-none"
              />
              <button
                type="button"
                aria-label="Next month"
                disabled={!canGoNext}
                onClick={() => onChangeMonth(shiftYearMonth(yearMonth, 1))}
                className="p-1.5 text-[#0d2621] hover:bg-[#e2e9e6] rounded-r-lg disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* 7-Column Calendar Grid */}
      <div className="grid grid-cols-7 gap-1.5">
        {WEEKDAYS.map((day) => (
          <div
            key={day}
            className="text-center text-[10px] font-semibold uppercase tracking-[0.08em] text-[#60746d] pb-1"
          >
            {day}
          </div>
        ))}
        {leadingBlanks.map((blank) => (
          <div key={`blank-${blank}`} className="min-h-[42px] sm:min-h-[46px]" />
        ))}
        {summary.days.map(renderCellContent)}
      </div>

      {/* Legend */}
      <div className="pt-2.5 border-t border-[#e2e9e6] flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-[#60746d]">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#ecfdf5] border border-[#a7f3d0]" />
          Collection Marked (click to view/edit)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-sm bg-white border border-[#cbd6d1]" />
          Not Marked Yet (click to enter)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#fef2f2] border border-[#fecaca]" />
          Month Ended Unmarked = Bus Did Not Run
        </span>
      </div>
    </div>
  )
}
