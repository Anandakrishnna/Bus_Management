import { describe, expect, it } from 'vitest'
import {
  classifyInsuranceStatus,
  classifyTaxStatus,
  computeMechanicalTotal,
  getCurrentInsurancePolicy,
  getNextTaxGenerationYear,
  getQuarterlyTaxDatesForYear,
} from '../lib/businessModules'

describe('Phase 3 business modules logic', () => {
  it('generates Kerala quarterly tax dates (Feb 14, May 14, Aug 14, Nov 14)', () => {
    expect(getQuarterlyTaxDatesForYear(2026)).toEqual([
      '2026-02-14',
      '2026-05-14',
      '2026-08-14',
      '2026-11-14',
    ])

    expect(getNextTaxGenerationYear(['2026-02-14', '2026-05-14', '2026-08-14', '2026-11-14'], 2026)).toBe(
      2027
    )
    expect(getNextTaxGenerationYear([], 2026)).toBe(2026)
  })

  it('classifies tax record status accurately', () => {
    expect(classifyTaxStatus({ due_date: '2026-05-14', status: 'paid' }, '2026-06-01').badge).toBe(
      'paid'
    )
    expect(
      classifyTaxStatus({ due_date: '2026-05-14', status: 'pending' }, '2026-05-15').badge
    ).toBe('overdue')
    expect(
      classifyTaxStatus({ due_date: '2026-08-14', status: 'pending' }, '2026-07-20').badge
    ).toBe('due_soon')
    expect(
      classifyTaxStatus({ due_date: '2026-11-14', status: 'pending' }, '2026-07-20').badge
    ).toBe('upcoming')
  })

  it('identifies current insurance policy and 30-day expiry warning boundary', () => {
    const current = getCurrentInsurancePolicy([
      { expiry_date: '2025-12-01' },
      { expiry_date: '2026-12-30' },
      { expiry_date: '2024-12-01' },
    ])
    expect(current?.expiry_date).toBe('2026-12-30')

    expect(classifyInsuranceStatus('2026-12-30', '2026-11-30')).toEqual({
      status: 'expiring_soon',
      daysRemaining: 30,
    })
    expect(classifyInsuranceStatus('2026-12-30', '2026-11-29')).toEqual({
      status: 'active',
      daysRemaining: 31,
    })
    expect(classifyInsuranceStatus('2026-12-01', '2026-12-02')).toEqual({
      status: 'expired',
      daysRemaining: -1,
    })
  })

  it('computes mechanical total cost as part_cost + labor_cost', () => {
    expect(computeMechanicalTotal(4500.5, 1250.25)).toBe(5750.75)
    expect(computeMechanicalTotal(0, 500)).toBe(500)
  })
})
