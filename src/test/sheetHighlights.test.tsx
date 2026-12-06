import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { findMonthlyPeakSheets, getSheetAllExpenseDetails } from '../lib/sheetHighlights'
import { SheetsListPage } from '../pages/SheetsListPage'
import type { DailySheetComputed, DailySheetCustomField } from '../types/database'

const sampleSheets: DailySheetComputed[] = [
  {
    id: 's1',
    bus_id: 'bus-1',
    sheet_date: '2026-12-02',
    driver_name: 'Suresh',
    conductor_name: 'Ramesh',
    cleaner_name: 'Anil',
    driver_wage: 1200,
    conductor_wage: 1000,
    cleaner_wage: 300,
    batha: 2500,
    diesel: 5500,
    oil_grease: 200,
    tyre: 0,
    spare_parts: 0,
    workshop: 800,
    stand_fee: 55,
    washing: 100,
    others_amount: 145,
    others_note: 'Tea',
    collection: 18000, // Highest collection, lower balance due to high diesel + workshop
    expense: 9300,
    balance: 8700,
    created_by: null,
    created_at: '',
    updated_at: '',
  },
  {
    id: 's2',
    bus_id: 'bus-1',
    sheet_date: '2026-12-04',
    driver_name: 'Manoj',
    conductor_name: 'Babu',
    cleaner_name: null,
    driver_wage: 1000,
    conductor_wage: 800,
    cleaner_wage: 0,
    batha: 1800,
    diesel: 2945,
    oil_grease: 0,
    tyre: 0,
    spare_parts: 0,
    workshop: 0,
    stand_fee: 55,
    washing: 0,
    others_amount: 0,
    others_note: null,
    collection: 16000,
    expense: 5000, // Includes ₹200 custom Toll
    balance: 11000, // Highest balance
    created_by: null,
    created_at: '',
    updated_at: '',
  },
]

const sampleCustomFields: DailySheetCustomField[] = [
  { id: 'cf-1', sheet_id: 's2', label: 'Toll', amount: 200 },
]

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({
    buses: [
      {
        id: 'bus-1',
        registration_number: 'KL07AB1234',
        name: 'Sreedevi',
        route: 'Kochi - Thrissur',
        registration_year: 2022,
        brake_date: null,
        created_at: '',
        updated_at: '',
        role: 'owner',
      },
    ],
    getBusRole: () => 'owner',
  }),
}))

vi.mock('../lib/supabase', () => ({
  supabase: {
    from: (table: string) => {
      const data =
        table === 'daily_sheets_computed'
          ? sampleSheets
          : table === 'daily_sheet_custom_fields'
            ? sampleCustomFields
            : []
      const result = Promise.resolve({ data, error: null })
      const builder = {
        eq: () => builder,
        in: () => builder,
        gte: () => builder,
        lte: () => builder,
        order: () => builder,
        then: result.then.bind(result),
      }
      return {
        select: () => builder,
      }
    },
  },
}))

describe('sheetHighlights and SheetsListPage', () => {
  it('identifies separate highest-collection and highest-balance sheets in a month', () => {
    const peaks = findMonthlyPeakSheets(sampleSheets)
    expect(peaks.highestCollection?.id).toBe('s1')
    expect(peaks.highestBalance?.id).toBe('s2')

    const details = getSheetAllExpenseDetails(sampleSheets[1], sampleCustomFields)
    expect(details.find((d) => d.label === 'Diesel')?.amount).toBe(2945)
    expect(details.find((d) => d.label === 'Toll')?.amount).toBe(200)
  })

  it('renders Highest Collection and Highest Balance cards with full details and no calendar', async () => {
    render(
      <MemoryRouter initialEntries={['/buses/bus-1/sheets']}>
        <Routes>
          <Route path="/buses/:busId/sheets" element={<SheetsListPage />} />
        </Routes>
      </MemoryRouter>
    )

    expect(await screen.findByText(/Highest Collection in Month/i)).toBeInTheDocument()
    expect(screen.getByText(/Highest Balance in Month/i)).toBeInTheDocument()
    expect(screen.queryByText(/Daily Collection Calendar/i)).not.toBeInTheDocument()

    // Peak amounts & full data from both sheets appear cleanly
    expect(screen.getAllByText('₹18,000').length).toBeGreaterThanOrEqual(2)
    expect(screen.getAllByText('₹11,000').length).toBeGreaterThanOrEqual(2)
    expect(screen.getByText(/Driver Suresh · Conductor Ramesh · Cleaner Anil/i)).toBeInTheDocument()
    expect(screen.getByText(/Others \(Tea\)/i)).toBeInTheDocument()
    expect(screen.getByText('Toll')).toBeInTheDocument()
  })
})
