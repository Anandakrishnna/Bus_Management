import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { ReportsPage } from '../pages/ReportsPage'

vi.mock('recharts', async () => {
  const actual = await vi.importActual<typeof import('recharts')>('recharts')
  return {
    ...actual,
    ResponsiveContainer: ({ children }: { children: React.ReactNode }) => (
      <div style={{ width: 600, height: 300 }}>{children}</div>
    ),
  }
})

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({
    buses: [
      {
        id: 'b1',
        registration_number: 'KL07AB1234',
        name: 'Sreedevi',
        route: 'Kochi - Thrissur',
        created_at: '',
        updated_at: '',
        role: 'owner',
      },
      {
        id: 'b2',
        registration_number: 'KL08CD5678',
        name: 'Kaveri',
        route: 'Thrissur - Palakkad',
        created_at: '',
        updated_at: '',
        role: 'owner',
      },
    ],
  }),
}))

const mockDatasets: Record<string, unknown[]> = {
  daily_sheets_computed: [
    {
      id: 's1',
      bus_id: 'b1',
      sheet_date: '2026-12-01',
      driver_name: null,
      conductor_name: null,
      cleaner_name: null,
      driver_wage: 1000,
      conductor_wage: 800,
      cleaner_wage: 0,
      diesel: 3000,
      oil_grease: 0,
      tyre: 0,
      spare_parts: 0,
      workshop: 0,
      stand_fee: 55,
      washing: 0,
      others_amount: 0,
      others_note: null,
      collection: 10000,
      batha: 1800,
      expense: 4855,
      balance: 5145,
      created_by: null,
      created_at: '',
      updated_at: '',
    },
  ],
  mechanical_works: [],
  non_mechanical_labor: [],
  bus_tax_records: [],
  bus_insurance: [],
}

vi.mock('../lib/supabase', () => ({
  supabase: {
    from: (table: string) => {
      const result = Promise.resolve({ data: mockDatasets[table] ?? [], error: null })
      const builder = {
        in: () => builder,
        eq: () => builder,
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

describe('ReportsPage integration', () => {
  it('renders P&L summary, supports All Buses toggle, and validates inverted dates', async () => {
    render(
      <MemoryRouter initialEntries={['/buses/b1/reports']}>
        <Routes>
          <Route path="/buses/:busId/reports" element={<ReportsPage />} />
        </Routes>
      </MemoryRouter>
    )

    expect(await screen.findByText('Bus P&L Summary', { exact: false })).toBeInTheDocument()
    expect(screen.getAllByText('₹10,000').length).toBeGreaterThanOrEqual(1)
    expect(screen.getAllByText('₹5,145').length).toBeGreaterThanOrEqual(1)

    fireEvent.click(screen.getByRole('button', { name: /all buses/i }))
    await waitFor(() => {
      expect(screen.getByText('Cross-Bus Profitability Comparison')).toBeInTheDocument()
    })

    // Inverted date validation prevents bad Postgres query
    fireEvent.change(screen.getByLabelText(/start date/i), { target: { value: '2026-12-20' } })
    fireEvent.change(screen.getByLabelText(/end date/i), { target: { value: '2026-12-01' } })
    expect(await screen.findByText(/Start date must be on or before end date/i)).toBeInTheDocument()
  })
})
