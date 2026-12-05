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
    const baseBox = `min-h-[42px] sm:min-h-[46px] p-1 sm:p-1.5 border flex flex-col justify-between transition-colors ${
      isToday ? 'ring-2 ring-inset ring-[#252923]' : ''
    }`

    if (cell.status === 'marked' && cell.sheet) {
      return (
        <Link
          key={cell.dateIso}
          to={`/buses/${busId}/sheets/${cell.sheet.id}`}
          aria-label={`${cell.dateIso}: Collection marked`}
          title={`${cell.dateIso}: Marked (${formatINR(Number(cell.sheet.balance))})`}
          className={`${baseBox} bg-[#d8dccb] border-[#b5bfa3] hover:border-[#252923] text-[#252923]`}
        >
          <div className="flex items-center justify-between gap-0.5">
            <span className="font-editorial text-xs sm:text-sm leading-none tabular-nums">
              {cell.dayNumber}
            </span>
            <Check className="h-3 w-3 text-[#3a4830] shrink-0" aria-hidden="true" />
          </div>
          {showBalance ? (
            <p className="text-[9px] font-medium tabular-nums text-[#252923] truncate leading-none">
              {formatINR(Number(cell.sheet.balance))}
            </p>
          ) : (
            <p className="text-[8px] font-semibold uppercase tracking-[0.06em] text-[#3a4830] truncate leading-none">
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
          className={`${baseBox} bg-[#efe2d4] border-[#d8c4b1] hover:border-[#9a4d32] text-[#692e19]`}
        >
          <span className="font-editorial text-xs sm:text-sm leading-none tabular-nums">
            {cell.dayNumber}
          </span>
          <p className="text-[8px] font-semibold uppercase tracking-[0.04em] text-[#823c23] truncate leading-none">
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
          className={`${baseBox} bg-[#f7f4ec] border-[#c9c7b9] hover:border-[#252923] text-[#252923]`}
        >
          <div className="flex items-center justify-between gap-0.5">
            <span className="font-editorial text-xs sm:text-sm leading-none tabular-nums">
              {cell.dayNumber}
            </span>
            <span
              aria-hidden="true"
              className={`h-1.5 w-1.5 ${
                cell.status === 'today_pending' ? 'bg-[#252923]' : 'bg-[#9a4d32]'
              }`}
            />
          </div>
          <p className="text-[8px] font-semibold uppercase tracking-[0.04em] text-[#62655c] truncate leading-none">
            {cell.status === 'today_pending' ? 'Today' : 'Unmarked'}
          </p>
        </Link>
      )
    }

    return (
      <div
        key={cell.dateIso}
        aria-label={`${cell.dateIso}: Upcoming`}
        className={`${baseBox} bg-[#e5e0d3]/60 border-[#c9c7b9] text-[#7f8276] opacity-70`}
      >
        <span className="font-editorial text-xs sm:text-sm leading-none tabular-nums">
          {cell.dayNumber}
        </span>
      </div>
    )
  }

  return (
    <div className="bg-[#f7f4ec] border border-[#c9c7b9] p-3 sm:p-4 space-y-3 max-w-2xl">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-[#c9c7b9] pb-2.5">
        <div>
          <p className="eyebrow">Daily Collection Calendar</p>
          <h2 className="font-editorial text-lg sm:text-xl text-[#252923] tracking-tight">
            {formatMonthHeading(yearMonth)}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] font-medium px-2 py-0.5 border border-[#b5bfa3] bg-[#d8dccb] text-[#252923] tabular-nums">
            {summary.markedDays} Marked
          </span>
          {summary.isMonthEnded ? (
            <span className="text-[10px] font-medium px-2 py-0.5 border border-[#d8c4b1] bg-[#efe2d4] text-[#823c23] tabular-nums">
              {summary.notRunDays} Bus Did Not Run
            </span>
          ) : (
            <span className="text-[10px] font-medium px-2 py-0.5 border border-[#c9c7b9] bg-[#eee9df] text-[#62655c] tabular-nums">
              {summary.unmarkedPastDays} Unmarked Past
            </span>
          )}

          {canSwitchMonth && onChangeMonth && (
            <div className="inline-flex items-center border border-[#c9c7b9] bg-[#eee9df]">
              <button
                type="button"
                aria-label="Previous month"
                onClick={() => onChangeMonth(shiftYearMonth(yearMonth, -1))}
                className="p-1.5 text-[#252923] hover:bg-[#dedfd2] cursor-pointer"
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
                className="bg-transparent px-2 py-1 text-xs font-medium text-[#252923] focus:outline-none"
              />
              <button
                type="button"
                aria-label="Next month"
                disabled={!canGoNext}
                onClick={() => onChangeMonth(shiftYearMonth(yearMonth, 1))}
                className="p-1.5 text-[#252923] hover:bg-[#dedfd2] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* 7-Column Calendar Grid */}
      <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
        {WEEKDAYS.map((day) => (
          <div
            key={day}
            className="text-center text-[10px] font-semibold uppercase tracking-[0.12em] text-[#62655c] pb-1"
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
      <div className="pt-2 border-t border-[#c9c7b9] flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-[#62655c]">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 bg-[#d8dccb] border border-[#b5bfa3]" />
          Collection Marked (click to view/edit)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 bg-[#f7f4ec] border border-[#c9c7b9]" />
          Not Marked Yet (click to enter)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 bg-[#efe2d4] border border-[#d8c4b1]" />
          Month Ended Unmarked = Bus Did Not Run
        </span>
      </div>
    </div>
  )
}
