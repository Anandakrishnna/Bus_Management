import { describe, expect, it } from 'vitest'
import {
  computeTyreLifecycle,
  computeTyrePositionHistory,
  formatTyreDuration,
} from '../lib/tyreLifecycle'
import type { BusTyre, BusTyreCase, BusTyrePosition } from '../types/database'

describe('tyreLifecycle', () => {
  it('computes stage durations, resole counts, and whole-life spend across multiple resoles', () => {
    const tyre: BusTyre = {
      id: 't1',
      bus_id: 'b1',
      position_label: 'Front Left',
      purchase_date: '2026-01-01',
      purchase_amount: 20000,
      serial_number: 'MRF-101',
      case_number: 3,
      notes: 'Radial',
      created_at: '',
      updated_at: '',
    }

    const cases: BusTyreCase[] = [
      {
        id: 'c1',
        tyre_id: 't1',
        bus_id: 'b1',
        case_number: 1,
        case_type: 'initial',
        event_date: '2026-01-01',
        amount: 0,
        serial_number: 'MRF-101',
        notes: 'Original fitment',
        created_at: '',
      },
      {
        id: 'c2',
        tyre_id: 't1',
        bus_id: 'b1',
        case_number: 2,
        case_type: 'resole',
        event_date: '2026-07-01',
        amount: 8500,
        serial_number: 'MRF-101',
        notes: '1st hot retread',
        created_at: '',
      },
      {
        id: 'c3',
        tyre_id: 't1',
        bus_id: 'b1',
        case_number: 3,
        case_type: 'resole',
        event_date: '2026-11-01',
        amount: 7200,
        serial_number: 'MRF-101',
        notes: '2nd cold retread',
        created_at: '',
      },
    ]

    const life = computeTyreLifecycle(tyre, cases, '2026-12-05')
    expect(life.resoleCount).toBe(2)
    expect(life.lastResoleDate).toBe('2026-11-01')
    expect(life.purchaseCost).toBe(20000)
    expect(life.resoleCostTotal).toBe(15700)
    expect(life.totalLifecycleCost).toBe(35700)
    expect(life.totalAgeDays).toBe(338)
    expect(life.currentStageDays).toBe(34)

    expect(life.stages).toHaveLength(3)
    expect(life.stages[0].stageLabel).toBe('Original Fitment')
    expect(life.stages[0].durationDays).toBe(181) // Jan 1 -> Jul 1
    expect(life.stages[0].amount).toBe(20000)
    expect(life.stages[1].stageLabel).toBe('1st Resole')
    expect(life.stages[1].durationDays).toBe(123) // Jul 1 -> Nov 1
    expect(life.stages[1].amount).toBe(8500)
    expect(life.stages[2].stageLabel).toBe('2nd Resole')
    expect(life.stages[2].durationDays).toBe(34) // Nov 1 -> Dec 5
    expect(life.stages[2].isActiveStage).toBe(true)
  })

  it('formats durations into compact readable strings', () => {
    expect(formatTyreDuration(null)).toBe('—')
    expect(formatTyreDuration(18)).toBe('18d')
    expect(formatTyreDuration(125)).toBe('4m 5d')
    expect(formatTyreDuration(400)).toBe('1y 1m')
  })

  it('computes chronological intervals and aggregates total time per position across rotations', () => {
    const tyre: Pick<BusTyre, 'position_label' | 'purchase_date' | 'created_at'> = {
      position_label: 'Front Left',
      purchase_date: '2026-01-01',
      created_at: '2026-01-01T00:00:00Z',
    }
    const positions: BusTyrePosition[] = [
      {
        id: 'p1',
        tyre_id: 't1',
        bus_id: 'b1',
        position_label: 'Front Left',
        changed_date: '2026-01-01',
        notes: 'Initial fitment',
        created_at: '2026-01-01T00:00:00Z',
      },
      {
        id: 'p2',
        tyre_id: 't1',
        bus_id: 'b1',
        position_label: 'Rear Left Inner',
        changed_date: '2026-05-01',
        notes: 'Rotated to rear',
        created_at: '2026-05-01T00:00:00Z',
      },
      {
        id: 'p3',
        tyre_id: 't1',
        bus_id: 'b1',
        position_label: 'Front Left',
        changed_date: '2026-09-01',
        notes: 'Moved back to front after resole',
        created_at: '2026-09-01T00:00:00Z',
      },
    ]

    const posHistory = computeTyrePositionHistory(tyre, positions, '2026-12-05')
    expect(posHistory.currentPositionDays).toBe(95) // Sep 1 -> Dec 5
    expect(posHistory.intervals).toHaveLength(3)
    expect(posHistory.intervals[0].durationDays).toBe(120) // Jan 1 -> May 1
    expect(posHistory.intervals[1].durationDays).toBe(123) // May 1 -> Sep 1
    expect(posHistory.intervals[2].durationDays).toBe(95) // Sep 1 -> Dec 5
    expect(posHistory.intervals[2].isCurrent).toBe(true)

    expect(posHistory.durationsByPosition).toHaveLength(2)
    expect(posHistory.durationsByPosition[0]).toMatchObject({
      positionLabel: 'Front Left',
      totalDays: 215, // 120 + 95
      stintsCount: 2,
      isCurrent: true,
    })
    expect(posHistory.durationsByPosition[1]).toMatchObject({
      positionLabel: 'Rear Left Inner',
      totalDays: 123,
      stintsCount: 1,
      isCurrent: false,
    })
  })
})
