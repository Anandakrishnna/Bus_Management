import { describe, expect, it } from 'vitest'
import { computeSheetTotals, getSheetWarnings } from '../lib/sheetCalculations'

describe('daily sheet calculations', () => {
  it('computes batha, expense, and balance without custom fields', () => {
    const totals = computeSheetTotals({
      driver_wage: 1200,
      conductor_wage: 1000,
      cleaner_wage: 600,
      diesel: 4500,
      oil_grease: 200,
      tyre: 0,
      spare_parts: 300,
      workshop: 0,
      stand_fee: 55,
      washing: 150,
      others_amount: 100,
      collection: 14000,
    })

    expect(totals.batha).toBe(2800)
    expect(totals.customTotal).toBe(0)
    expect(totals.expense).toBe(8105)
    expect(totals.balance).toBe(5895)
  })

  it('adds custom fields into expense and subtracts them from balance', () => {
    const totals = computeSheetTotals(
      {
        driver_wage: 1000,
        conductor_wage: 900,
        cleaner_wage: 0,
        diesel: 3000,
        oil_grease: 0,
        tyre: 0,
        spare_parts: 0,
        workshop: 0,
        stand_fee: 55,
        washing: 100,
        others_amount: 0,
        collection: 8000,
      },
      [
        { amount: 150 },
        { amount: 250 },
      ]
    )

    expect(totals.batha).toBe(1900)
    expect(totals.customTotal).toBe(400)
    expect(totals.expense).toBe(5455)
    expect(totals.balance).toBe(2545)
  })

  it('emits non-blocking warnings when stand_fee != 55 or balance < 0', () => {
    const clean = getSheetWarnings(55, 1200)
    expect(clean).toEqual([])

    const warned = getSheetWarnings(60, -250)
    expect(warned.map((w) => w.code)).toEqual(['stand_fee', 'negative_balance'])
  })
})
