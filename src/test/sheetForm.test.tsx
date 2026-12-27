import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { SheetFormPage } from '../pages/SheetFormPage'
import { DuplicateSheetDateError } from '../lib/sheetsService'

const mockSaveDailySheet = vi.fn()
const mockMaybeSingle = vi.fn()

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
    getBusRole: () => 'owner',
  }),
}))

vi.mock('../lib/supabase', () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: () => ({
          order: () => ({
            limit: () => ({
              maybeSingle: mockMaybeSingle,
            }),
          }),
        }),
      }),
    }),
  },
}))

vi.mock('../lib/sheetsService', async () => {
  const actual = await vi.importActual<typeof import('../lib/sheetsService')>('../lib/sheetsService')
  return {
    ...actual,
    saveDailySheet: (...args: unknown[]) => mockSaveDailySheet(...args),
  }
})

describe('SheetFormPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockMaybeSingle.mockResolvedValue({
      data: {
        driver_name: 'Suresh',
        conductor_name: 'Manoj',
        cleaner_name: 'Babu',
      },
    })
  })

  it('prefills crew names, computes live totals with custom items, and shows non-blocking warnings', async () => {
    mockSaveDailySheet.mockResolvedValue('sheet-99')

    render(
      <MemoryRouter initialEntries={['/buses/bus-1/sheets/new']}>
        <Routes>
          <Route path="/buses/:busId/sheets/new" element={<SheetFormPage />} />
          <Route path="/buses/:busId/sheets/:sheetId" element={<div>Saved Sheet View</div>} />
        </Routes>
      </MemoryRouter>
    )

    await waitFor(() => {
      expect(screen.getByLabelText(/^driver$/i)).toHaveValue('Suresh')
    })
    expect(screen.getByLabelText(/^conductor$/i)).toHaveValue('Manoj')
    expect(screen.getByLabelText(/^cleaner$/i)).toHaveValue('Babu')
    expect(screen.queryByText(/Negative balance/i)).not.toBeInTheDocument()

    fireEvent.change(screen.getByLabelText(/driver wage/i), { target: { value: '1000' } })
    fireEvent.change(screen.getByLabelText(/stand fee/i), { target: { value: '70' } })
    fireEvent.change(screen.getByLabelText(/collection/i), { target: { value: '800' } })

    fireEvent.click(screen.getByRole('button', { name: /add item/i }))
    fireEvent.change(screen.getByLabelText(/extra item 1 label/i), { target: { value: 'Toll' } })
    fireEvent.change(screen.getByLabelText(/extra item 1 amount/i), { target: { value: '100' } })

    // Stand Fee != 55 and negative balance (-370) warnings appear without blocking save
    expect(screen.getByText(/Stand Fee is ₹70/i)).toBeInTheDocument()
    expect(screen.getByText(/Negative balance/i)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /save sheet/i }))

    await waitFor(() => {
      expect(mockSaveDailySheet).toHaveBeenCalled()
    })
    expect(await screen.findByText('Saved Sheet View')).toBeInTheDocument()
  })

  it('shows Open existing sheet button on duplicate date conflict', async () => {
    mockSaveDailySheet.mockRejectedValue(new DuplicateSheetDateError('existing-123'))

    render(
      <MemoryRouter initialEntries={['/buses/bus-1/sheets/new']}>
        <Routes>
          <Route path="/buses/:busId/sheets/new" element={<SheetFormPage />} />
          <Route path="/buses/:busId/sheets/:sheetId" element={<div>Existing Sheet Page</div>} />
        </Routes>
      </MemoryRouter>
    )

    await waitFor(() => {
      expect(screen.getByLabelText(/^driver$/i)).toHaveValue('Suresh')
    })

    fireEvent.click(screen.getByRole('button', { name: /save sheet/i }))

    const openBtn = await screen.findByRole('button', { name: /open existing sheet/i })
    fireEvent.click(openBtn)
    expect(await screen.findByText('Existing Sheet Page')).toBeInTheDocument()
  })
})
