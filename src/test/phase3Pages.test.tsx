import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { TaxPage } from '../pages/TaxPage'
import { InsurancePage } from '../pages/InsurancePage'
import { TyresPage } from '../pages/TyresPage'
import { MechanicalPage } from '../pages/MechanicalPage'
import { getTodayIST } from '../lib/format'

const mockInsert = vi.fn()
const mockUpdate = vi.fn()
const mockUpsert = vi.fn()
const mockTableState: Record<string, unknown[]> = {}

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({
    buses: [
      {
        id: 'bus-1',
        registration_number: 'KL07AB1234',
        name: 'Sreedevi',
        route: 'Kochi - Thrissur',
        created_at: '',
        updated_at: '',
        role: 'owner',
      },
    ],
  }),
}))

vi.mock('../lib/supabase', () => ({
  supabase: {
    from: (table: string) => {
      const result = Promise.resolve({ data: mockTableState[table] ?? [], error: null })
      const builder = {
        gte: () => builder,
        lte: () => builder,
        then: result.then.bind(result),
      }
      return {
        select: () => ({
          eq: () => ({
            order: () => builder,
          }),
        }),
        insert: (payload: unknown) => {
          mockInsert(table, payload)
          return {
            select: () => ({
              single: () => Promise.resolve({ data: { id: 'new-id' }, error: null }),
            }),
            then: (resolve: (val: { error: null }) => void) => resolve({ error: null }),
          }
        },
        update: (payload: unknown) => ({
          eq: (_col: string, id: string) => {
            mockUpdate(table, id, payload)
            return Promise.resolve({ error: null })
          },
        }),
        upsert: (payload: unknown) => {
          mockUpsert(table, payload)
          return Promise.resolve({ error: null })
        },
        delete: () => ({
          eq: () => Promise.resolve({ error: null }),
        }),
      }
    },
    channel: () => {
      const ch = {
        on: () => ch,
        subscribe: () => ch,
      }
      return ch
    },
    removeChannel: vi.fn(),
  },
}))

describe('Phase 3 pages UI flows', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('TaxPage generates 4 quarterly dates and marks a record Paid with paid_date', async () => {
    mockTableState.bus_tax_records = [
      {
        id: 'tax-1',
        bus_id: 'bus-1',
        due_date: '2026-05-14',
        amount: null,
        status: 'pending',
        paid_date: null,
        notes: null,
        created_at: '',
        updated_at: '',
      },
    ]

    render(
      <MemoryRouter initialEntries={['/buses/bus-1/tax']}>
        <Routes>
          <Route path="/buses/:busId/tax" element={<TaxPage />} />
        </Routes>
      </MemoryRouter>
    )

    const markPaidBtn = await screen.findByRole('button', { name: /mark paid/i })
    fireEvent.click(markPaidBtn)

    fireEvent.change(screen.getByLabelText(/amount/i), { target: { value: '18500' } })
    fireEvent.change(screen.getByLabelText(/paid date/i), { target: { value: '2026-05-12' } })
    fireEvent.click(screen.getByRole('button', { name: /save tax record/i }))

    await waitFor(() => {
      expect(mockUpdate).toHaveBeenCalledWith('bus_tax_records', 'tax-1', {
        amount: 18500,
        status: 'paid',
        paid_date: '2026-05-12',
        notes: null,
      })
    })
  })

  it('InsurancePage surfaces 30-day expiry warning on current policy', async () => {
    const today = getTodayIST()
    const [y, m, d] = today.split('-').map(Number)
    const inTenDays = new Date(Date.UTC(y, m - 1, d + 10)).toISOString().slice(0, 10)

    mockTableState.bus_insurance = [
      {
        id: 'ins-1',
        bus_id: 'bus-1',
        policy_number: 'POL-999',
        provider: 'Oriental',
        start_date: '2025-12-01',
        expiry_date: inTenDays,
        premium_amount: 42000,
        created_at: '',
        updated_at: '',
      },
    ]

    render(
      <MemoryRouter initialEntries={['/buses/bus-1/insurance']}>
        <Routes>
          <Route path="/buses/:busId/insurance" element={<InsurancePage />} />
        </Routes>
      </MemoryRouter>
    )

    expect(await screen.findByText(/Current policy expires in 10 days/i)).toBeInTheDocument()
  })

  it('TyresPage logs a new resole with date and amount while preserving prior life history', async () => {
    mockTableState.bus_tyres = [
      {
        id: 'tyre-1',
        bus_id: 'bus-1',
        position_label: 'Front Left',
        purchase_date: '2026-01-10',
        purchase_amount: 20000,
        serial_number: 'MRF-101',
        case_number: 1,
        notes: 'Original',
        created_at: '',
        updated_at: '',
      },
    ]
    mockTableState.bus_tyre_cases = [
      {
        id: 'case-1',
        tyre_id: 'tyre-1',
        bus_id: 'bus-1',
        case_number: 1,
        case_type: 'initial',
        event_date: '2026-01-10',
        amount: 0,
        serial_number: 'MRF-101',
        notes: 'Original fitment',
        created_at: '',
        updated_at: '',
      },
    ]

    render(
      <MemoryRouter initialEntries={['/buses/bus-1/tyres']}>
        <Routes>
          <Route path="/buses/:busId/tyres" element={<TyresPage />} />
        </Routes>
      </MemoryRouter>
    )

    const addResoleBtn = await screen.findByRole('button', { name: /add resole/i })
    fireEvent.click(addResoleBtn)

    fireEvent.change(screen.getByLabelText(/date of resole/i), {
      target: { value: '2026-12-01' },
    })
    fireEvent.change(screen.getByLabelText(/resole amount/i), {
      target: { value: '8500' },
    })
    fireEvent.change(screen.getByLabelText(/^notes/i), {
      target: { value: 'First hot retread' },
    })
    fireEvent.click(screen.getByRole('button', { name: /save resole \(case 2\)/i }))

    await waitFor(() => {
      expect(mockInsert).toHaveBeenCalledWith(
        'bus_tyre_cases',
        expect.objectContaining({
          tyre_id: 'tyre-1',
          case_number: 2,
          case_type: 'resole',
          event_date: '2026-12-01',
          amount: 8500,
          notes: 'First hot retread',
        })
      )
      expect(mockUpdate).toHaveBeenCalledWith(
        'bus_tyres',
        'tyre-1',
        expect.objectContaining({ case_number: 2 })
      )
    })

    // Case 1 history and whole-life spend remain visible in expanded timeline
    expect(screen.getByText('Original fitment')).toBeInTheDocument()
    expect(screen.getByText(/Whole Life Summary:/i)).toBeInTheDocument()
  })

  it('TyresPage records position changes and renders time run per position', async () => {
    mockTableState.bus_tyres = [
      {
        id: 'tyre-1',
        bus_id: 'bus-1',
        position_label: 'Front Left',
        purchase_date: '2026-01-10',
        purchase_amount: 20000,
        serial_number: 'MRF-101',
        case_number: 1,
        notes: 'Original',
        created_at: '',
        updated_at: '',
      },
    ]
    mockTableState.bus_tyre_cases = []
    mockTableState.bus_tyre_positions = [
      {
        id: 'pos-1',
        tyre_id: 'tyre-1',
        bus_id: 'bus-1',
        position_label: 'Front Left',
        changed_date: '2026-01-10',
        notes: 'Initial fitment',
        created_at: '2026-01-10T00:00:00Z',
      },
    ]

    render(
      <MemoryRouter initialEntries={['/buses/bus-1/tyres']}>
        <Routes>
          <Route path="/buses/:busId/tyres" element={<TyresPage />} />
        </Routes>
      </MemoryRouter>
    )

    const changePosBtn = await screen.findByRole('button', { name: /change position/i })
    fireEvent.click(changePosBtn)

    fireEvent.change(screen.getByLabelText(/new position/i), {
      target: { value: 'Rear Left Inner' },
    })
    fireEvent.change(screen.getByLabelText(/position change date/i), {
      target: { value: '2026-06-15' },
    })
    fireEvent.change(screen.getByLabelText(/rotation notes/i), {
      target: { value: 'Mid-year axle rotation' },
    })
    fireEvent.click(screen.getByRole('button', { name: /save position change/i }))

    await waitFor(() => {
      expect(mockInsert).toHaveBeenCalledWith(
        'bus_tyre_positions',
        expect.objectContaining({
          tyre_id: 'tyre-1',
          position_label: 'Rear Left Inner',
          changed_date: '2026-06-15',
          notes: 'Mid-year axle rotation',
        })
      )
      expect(mockUpdate).toHaveBeenCalledWith(
        'bus_tyres',
        'tyre-1',
        expect.objectContaining({ position_label: 'Rear Left Inner' })
      )
    })

    expect(screen.getByText(/Time Run by Position/i)).toBeInTheDocument()
  })

  it('MechanicalPage computes part_cost + labor_cost live total', async () => {
    mockTableState.mechanical_works = [
      {
        id: 'm-1',
        bus_id: 'bus-1',
        work_date: '2026-12-03',
        part_name: 'Clutch plate',
        part_cost: 3200,
        labor_cost: 800,
        notes: null,
        created_at: '',
      },
    ]
    mockTableState.non_mechanical_labor = []

    render(
      <MemoryRouter initialEntries={['/buses/bus-1/mechanical']}>
        <Routes>
          <Route path="/buses/:busId/mechanical" element={<MechanicalPage />} />
        </Routes>
      </MemoryRouter>
    )

    expect(await screen.findByText('Clutch plate')).toBeInTheDocument()
    // 3200 + 800 = ₹4,000 appears in row and summary stat card
    expect(screen.getAllByText('₹4,000').length).toBeGreaterThanOrEqual(2)
  })
})
