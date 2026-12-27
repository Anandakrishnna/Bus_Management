import { describe, expect, it, vi } from 'vitest'
import {
  buildSingleSheetPdfRows,
  downloadMonthlySheetsPdf,
  downloadSingleSheetPdf,
  formatPdfINR,
} from '../lib/sheetPdfExport'

const mockSave = vi.fn()
const mockAutoTable = vi.fn()

vi.mock('jspdf', () => ({
  default: vi.fn().mockImplementation(() => ({
    internal: { pageSize: { getWidth: () => 595 } },
    setFillColor: vi.fn(),
    setDrawColor: vi.fn(),
    rect: vi.fn(),
    roundedRect: vi.fn(),
    setTextColor: vi.fn(),
    setFont: vi.fn(),
    setFontSize: vi.fn(),
    text: vi.fn(),
    save: mockSave,
  })),
}))

vi.mock('jspdf-autotable', () => ({
  default: (...args: unknown[]) => mockAutoTable(...args),
}))

describe('sheetPdfExport', () => {
  it('formats INR cleanly with Rs. prefix and builds single sheet rows with custom items', () => {
    expect(formatPdfINR(12500)).toBe('Rs. 12,500')
    expect(formatPdfINR(-55)).toBe('-Rs. 55')

    const rows = buildSingleSheetPdfRows({
      bus: { registration_number: 'KL36A6884', name: 'Prestige', route: 'Parappanangadi - Tirur' },
      sheetDate: '2026-12-27',
      driverName: 'Suresh',
      conductorName: 'Manoj',
      cleanerName: '',
      driverWage: 1200,
      conductorWage: 1000,
      cleanerWage: 0,
      diesel: 3500,
      oilGrease: 0,
      tyre: 0,
      spareParts: 0,
      workshop: 0,
      standFee: 55,
      washing: 100,
      othersAmount: 200,
      othersNote: 'Parking',
      collection: 11000,
      batha: 2200,
      expense: 6305,
      balance: 4695,
      customFields: [{ label: 'Toll', amount: 250 }],
    })

    expect(rows).toContainEqual(['Batha Subtotal', 'Rs. 2,200'])
    expect(rows).toContainEqual(['Others (Parking)', 'Rs. 200'])
    expect(rows).toContainEqual(['Extra: Toll', 'Rs. 250'])
  })

  it('generates and saves single-sheet and monthly-sheets PDFs', async () => {
    mockSave.mockClear()
    mockAutoTable.mockClear()

    await downloadSingleSheetPdf({
      bus: { registration_number: 'KL 36 A 6884', name: 'Prestige', route: null },
      sheetDate: '2026-12-27',
      driverName: 'Suresh',
      conductorName: '',
      cleanerName: '',
      driverWage: 1000,
      conductorWage: 0,
      cleanerWage: 0,
      diesel: 2000,
      oilGrease: 0,
      tyre: 0,
      spareParts: 0,
      workshop: 0,
      standFee: 55,
      washing: 0,
      othersAmount: 0,
      othersNote: '',
      collection: 6000,
      batha: 1000,
      expense: 3055,
      balance: 2945,
      customFields: [],
    })

    expect(mockAutoTable).toHaveBeenCalledTimes(1)
    expect(mockSave).toHaveBeenCalledWith('Bus_KL36A6884_Sheet_2026-12-27.pdf')

    mockSave.mockClear()
    mockAutoTable.mockClear()

    await downloadMonthlySheetsPdf({
      bus: { registration_number: 'KL 36 A 6884', name: 'Prestige', route: null },
      yearMonth: '2026-12',
      sheets: [
        {
          id: 's1',
          bus_id: 'b1',
          sheet_date: '2026-12-27',
          driver_name: 'Suresh',
          conductor_name: 'Manoj',
          cleaner_name: null,
          driver_wage: 1000,
          conductor_wage: 800,
          cleaner_wage: 0,
          diesel: 2000,
          oil_grease: 0,
          tyre: 0,
          spare_parts: 0,
          workshop: 0,
          stand_fee: 55,
          washing: 0,
          others_amount: 0,
          others_note: null,
          collection: 6000,
          batha: 1800,
          expense: 3855,
          balance: 2145,
          created_by: 'u1',
          created_at: '',
          updated_at: '',
        },
      ],
      customFieldsBySheet: {},
    })

    expect(mockAutoTable).toHaveBeenCalledTimes(1)
    expect(mockSave).toHaveBeenCalledWith('Bus_KL36A6884_Sheets_2026-12.pdf')
  })
})
