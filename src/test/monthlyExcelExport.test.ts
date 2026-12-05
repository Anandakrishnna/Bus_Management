import { describe, expect, it } from 'vitest'
import { buildMonthlyWorkbookMatrices } from '../lib/monthlyExcelExport'

describe('monthlyExcelExport', () => {
  it('sums whole collection balance and subtracts mechanical, labor, tax, and insurance expenses', () => {
    const matrices = buildMonthlyWorkbookMatrices({
      bus: {
        registration_number: 'KL07AB1234',
        name: 'Sreedevi',
        route: 'Kochi - Thrissur',
      },
      yearMonth: '2026-12',
      sheets: [
        {
          id: 's1',
          bus_id: 'b1',
          sheet_date: '2026-12-01',
          driver_name: 'Suresh',
          conductor_name: 'Ramesh',
          cleaner_name: null,
          driver_wage: 1000,
          conductor_wage: 800,
          cleaner_wage: 0,
          batha: 1800,
          diesel: 2000,
          oil_grease: 0,
          tyre: 0,
          spare_parts: 0,
          workshop: 0,
          stand_fee: 55,
          washing: 100,
          others_amount: 0,
          others_note: null,
          collection: 10000,
          expense: 4205,
          balance: 5795,
          created_by: 'u1',
          created_at: '',
          updated_at: '',
        },
        {
          id: 's2',
          bus_id: 'b1',
          sheet_date: '2026-12-02',
          driver_name: 'Suresh',
          conductor_name: 'Ramesh',
          cleaner_name: null,
          driver_wage: 1000,
          conductor_wage: 800,
          cleaner_wage: 0,
          batha: 1800,
          diesel: 2000,
          oil_grease: 0,
          tyre: 0,
          spare_parts: 0,
          workshop: 0,
          stand_fee: 55,
          washing: 0,
          others_amount: 0,
          others_note: null,
          collection: 9000,
          expense: 3855,
          balance: 5145,
          created_by: 'u1',
          created_at: '',
          updated_at: '',
        },
      ],
      customFields: [{ id: 'cf1', sheet_id: 's1', label: 'Toll', amount: 250 }],
      mechanicalWorks: [
        {
          id: 'm1',
          bus_id: 'b1',
          work_date: '2026-12-02',
          part_name: 'Brake Shoe',
          part_cost: 3200,
          labor_cost: 800,
          notes: 'Rear axle',
          created_at: '',
        },
      ],
      nonMechanicalLabor: [
        {
          id: 'l1',
          bus_id: 'b1',
          work_date: '2026-12-03',
          description: 'Body polish',
          cost: 500,
          notes: null,
          created_at: '',
        },
      ],
      taxRecords: [
        {
          id: 't1',
          bus_id: 'b1',
          due_date: '2026-11-14',
          amount: 2000,
          status: 'paid',
          paid_date: '2026-12-04',
          notes: null,
          created_at: '',
          updated_at: '',
        },
      ],
      insurancePolicies: [
        {
          id: 'i1',
          bus_id: 'b1',
          policy_number: 'POL-1',
          provider: 'NIC',
          start_date: '2026-12-01',
          expiry_date: '2027-11-30',
          premium_amount: 1000,
          created_at: '',
          updated_at: '',
        },
      ],
      tyreResoles: [
        {
          id: 'tr1',
          tyre_id: 'ty1',
          bus_id: 'b1',
          case_number: 2,
          case_type: 'resole',
          event_date: '2026-12-03',
          amount: 1500,
          serial_number: 'MRF-101',
          notes: '1st Resole',
          created_at: '',
        },
      ],
    })

    // Whole Collection Balance = 5795 + 5145 = 10940
    // Deductions = 4000 (mech) + 500 (labor) + 2000 (tax) + 1000 (ins) + 1500 (tyre resole) = 9000
    // Final Net Balance = 10940 - 9000 = 1940
    expect(matrices.summary.daysLogged).toBe(2)
    expect(matrices.summary.totalCollection).toBe(19000)
    expect(matrices.summary.totalSheetExpense).toBe(8060)
    expect(matrices.summary.wholeCollectionBalance).toBe(10940)
    expect(matrices.summary.mechanicalTotal).toBe(4000)
    expect(matrices.summary.nonMechanicalTotal).toBe(500)
    expect(matrices.summary.taxPaidTotal).toBe(2000)
    expect(matrices.summary.insuranceTotal).toBe(1000)
    expect(matrices.summary.tyreResoleTotal).toBe(1500)
    expect(matrices.summary.totalDeductions).toBe(9000)
    expect(matrices.summary.finalNetBalance).toBe(1940)

    // Verify daily sheet rows end with Total, Deduction, and Final Net Balance rows
    const lastRow = matrices.dailySheetRows[matrices.dailySheetRows.length - 1]
    expect(lastRow[0]).toBe('FINAL NET BALANCE')
    expect(lastRow[lastRow.length - 1]).toBe(1940)
  })
})
