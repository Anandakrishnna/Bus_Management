import { describe, expect, it } from 'vitest'
import { buildMonthCalendar, shiftYearMonth } from '../lib/sheetCalendar'
import type { DailySheetComputed } from '../types/database'

function makeSheet(date: string, balance = 1500): DailySheetComputed {
  return {
    id: `sheet-${date}`,
    bus_id: 'bus-1',
    sheet_date: date,
    driver_name: null,
    conductor_name: null,
    cleaner_name: null,
    driver_wage: 0,
    conductor_wage: 0,
    cleaner_wage: 0,
    batha: 0,
    diesel: 0,
    oil_grease: 0,
    tyre: 0,
    spare_parts: 0,
    workshop: 0,
    stand_fee: 55,
    washing: 0,
    others_amount: 0,
    others_note: null,
    collection: balance + 55,
    expense: 55,
    balance,
    created_by: 'owner-1',
    created_at: '',
    updated_at: '',
  }
}

describe('sheetCalendar', () => {
  it('classifies ongoing month days into marked, unmarked, today_pending, and upcoming', () => {
    const summary = buildMonthCalendar(
      '2026-12',
      [makeSheet('2026-12-01'), makeSheet('2026-12-03')],
      '2026-12-05'
    )

    expect(summary.isMonthEnded).toBe(false)
    expect(summary.daysInMonth).toBe(31)
    expect(summary.markedDays).toBe(2)
    expect(summary.notRunDays).toBe(0)
    expect(summary.unmarkedPastDays).toBe(2) // Dec 02, Dec 04
    expect(summary.days[0]?.status).toBe('marked')
    expect(summary.days[1]?.status).toBe('unmarked')
    expect(summary.days[2]?.status).toBe('marked')
    expect(summary.days[3]?.status).toBe('unmarked')
    expect(summary.days[4]?.status).toBe('today_pending')
    expect(summary.days[5]?.status).toBe('upcoming')
  })

  it('marks every unmarked day in a completed month as not_run (Bus Did Not Run)', () => {
    const summary = buildMonthCalendar(
      '2026-11',
      [makeSheet('2026-11-10'), makeSheet('2026-11-20')],
      '2026-12-05'
    )

    expect(summary.isMonthEnded).toBe(true)
    expect(summary.daysInMonth).toBe(30)
    expect(summary.markedDays).toBe(2)
    expect(summary.notRunDays).toBe(28)
    expect(summary.days.find((d) => d.dateIso === '2026-11-10')?.status).toBe('marked')
    expect(summary.days.find((d) => d.dateIso === '2026-11-11')?.status).toBe('not_run')
  })

  it('shifts YYYY-MM months forward and backward cleanly', () => {
    expect(shiftYearMonth('2026-01', -1)).toBe('2025-12')
    expect(shiftYearMonth('2026-12', 1)).toBe('2027-01')
  })
})
