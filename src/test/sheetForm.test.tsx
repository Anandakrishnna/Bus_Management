import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { SheetFormPage } from '../pages/SheetFormPage'
import { DuplicateSheetDateError } from '../lib/sheetsService'

const mockSaveDailySheet = vi.fn()
const mockMaybeSingle = vi.fn()
const mockSingleSheet = vi.fn()
const mockDeleteSheet = vi.fn()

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
    from: (table: string) => ({
      select: () => ({
        eq: () => ({
          eq: () => ({
            single: mockSingleSheet,
          }),
          order: () => {
            if (table === 'daily_sheet_custom_fields') {
              return Promise.resolve({ data: [], error: null })
            }
            return {
              limit: () => ({
                maybeSingle: mockMaybeSingle,
              }),
            }
          },
        }),
      }),
      delete: () => ({
        eq: () => ({
          eq: (...args: unknown[]) => mockDeleteSheet(table, ...args),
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
    mockSingleSheet.mockResolvedValue({
      data: {
        id: 'sheet-99',
        bus_id: 'bus-1',
        sheet_date: '2026-12-31',
        driver_name: 'Suni',
        conductor_name: 'Ani',
        cleaner_name: null,
        driver_wage: 0,
        conductor_wage: 0,
        cleaner_wage: 0,
        diesel: 0,
        oil_grease: 0,
        tyre: 0,
        spare_parts: 0,
        workshop: 0,
        stand_fee: 55,
        washing: 0,
        others_amount: 0,
        others_note: null,
        collection: 10000,
        created_by: 'owner-1',
        created_at: '',
        updated_at: '',
      },
      error: null,
    })
    mockDeleteSheet.mockResolvedValue({ error: null })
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

  it('provides Save, Edit, and Delete options after entering a sheet', async () => {
    mockSaveDailySheet.mockResolvedValue('sheet-99')

    render(
      <MemoryRouter initialEntries={['/buses/bus-1/sheets/new']}>
        <Routes>
          <Route path="/buses/:busId/sheets" element={<div>Sheets Directory</div>} />
          <Route path="/buses/:busId/sheets/new" element={<SheetFormPage />} />
          <Route path="/buses/:busId/sheets/:sheetId" element={<SheetFormPage />} />
        </Routes>
      </MemoryRouter>
    )

    await waitFor(() => {
      expect(screen.getByLabelText(/^driver$/i)).toHaveValue('Suresh')
    })

    fireEvent.change(screen.getByLabelText(/collection/i), { target: { value: '10000' } })
    fireEvent.click(screen.getByRole('button', { name: /save sheet/i }))

    // Lands in saved view with Edit and Delete options
    expect(await screen.findByText('Saved Daily Sheet')).toBeInTheDocument()
    const editButtons = screen.getAllByRole('button', { name: /^edit$/i })
    expect(editButtons.length).toBeGreaterThan(0)
    const deleteButtons = screen.getAllByRole('button', { name: /^delete$/i })
    expect(deleteButtons.length).toBeGreaterThan(0)

    // Click Edit -> Save Changes
    fireEvent.click(editButtons[0])
    expect(await screen.findByText('Edit Daily Sheet')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText(/collection/i), { target: { value: '12500' } })
    fireEvent.click(screen.getByRole('button', { name: /save changes/i }))

    await waitFor(() => {
      expect(mockSaveDailySheet).toHaveBeenCalledTimes(2)
    })
    expect(await screen.findByText('Saved Daily Sheet')).toBeInTheDocument()

    // Click Delete -> confirm -> navigates back to Sheets Directory
    fireEvent.click(screen.getAllByRole('button', { name: /^delete$/i })[0])
    fireEvent.click(await screen.findByRole('button', { name: /delete sheet/i }))

    await waitFor(() => {
      expect(mockDeleteSheet).toHaveBeenCalledWith('daily_sheets', 'bus_id', 'bus-1')
    })
    expect(await screen.findByText('Sheets Directory')).toBeInTheDocument()
  })
})
