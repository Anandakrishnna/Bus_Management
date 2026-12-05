import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import {
  buildBusProfitabilityRows,
  buildExpenseBreakdown,
  buildTimeSeries,
  generateProfitabilityCsv,
} from '../lib/reports'
import { AdminAnalyticsPage } from '../pages/AdminAnalyticsPage'
import type { BusWithRole, DailySheetComputed } from '../types/database'

vi.mock('../lib/supabase', () => ({
  supabase: {
    rpc: vi.fn().mockResolvedValue({
      data: [
        {
          total_users: 14,
          total_owners: 8,
          total_managers: 6,
          total_buses: 12,
          sheets_last_7_days: 45,
          sheets_last_30_days: 190,
          active_users_last_30_days: 11,
        },
      ],
      error: null,
    }),
  },
}))

const sampleBuses: BusWithRole[] = [
  {
    id: 'b1',
    registration_number: 'KL07AB1234',
    name: 'Sreedevi',
    route: 'Kochi - Thrissur',
    registration_year: null,
    brake_date: null,
    created_at: '',
    updated_at: '',
    role: 'owner',
  },
  {
    id: 'b2',
    registration_number: 'KL08CD5678',
    name: 'Kaveri',
    route: null,
    registration_year: null,
    brake_date: null,
    created_at: '',
    updated_at: '',
    role: 'manager', // manager buses excluded from owner P&L
  },
]

const sampleSheets: DailySheetComputed[] = [
  {
    id: 's1',
    bus_id: 'b1',
    sheet_date: '2026-12-01',
    driver_name: null,
    conductor_name: null,
    cleaner_name: null,
    driver_wage: 1200,
    conductor_wage: 1000,
    cleaner_wage: 0,
    diesel: 4000,
    oil_grease: 200,
    tyre: 0,
    spare_parts: 0,
    workshop: 0,
    stand_fee: 55,
    washing: 100,
    others_amount: 0,
    others_note: null,
    collection: 12000,
    batha: 2200,
    expense: 6655, // includes 100 custom item
    balance: 5345,
    created_by: null,
    created_at: '',
    updated_at: '',
  },
]

describe('Phase 4 reports & admin analytics', () => {
  it('computes cross-bus P&L combining sheets, mechanical, labor, paid tax, and insurance', () => {
    const rows = buildBusProfitabilityRows({
      buses: sampleBuses,
      sheets: sampleSheets,
      mechanicalWorks: [
        {
          id: 'm1',
          bus_id: 'b1',
          work_date: '2026-12-02',
          part_name: 'Clutch',
          part_cost: 2000,
          labor_cost: 500,
          notes: null,
          created_at: '',
        },
      ],
      nonMechanicalLabor: [
        {
          id: 'l1',
          bus_id: 'b1',
          work_date: '2026-12-02',
          description: 'Body wash',
          cost: 300,
          notes: null,
          created_at: '',
        },
      ],
      taxRecords: [
        {
          id: 't1',
          bus_id: 'b1',
          due_date: '2026-11-14',
          amount: 1000,
          status: 'paid',
          paid_date: '2026-12-01',
          notes: null,
          created_at: '',
          updated_at: '',
        },
        {
          id: 't2',
          bus_id: 'b1',
          due_date: '2026-08-14',
          amount: 9999,
          status: 'pending',
          paid_date: null,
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
          provider: 'NIA',
          start_date: '2026-12-01',
          expiry_date: '2027-11-30',
          premium_amount: 500,
          created_at: '',
          updated_at: '',
        },
      ],
    })

    expect(rows).toHaveLength(1)
    expect(rows[0].collection).toBe(12000)
    expect(rows[0].sheetBalance).toBe(5345)
    expect(rows[0].overheadsTotal).toBe(4300) // 2500 + 300 + 1000 + 500
    expect(rows[0].netProfit).toBe(1045)
  })

  it('builds time series, expense breakdown including custom items, and CSV output', () => {
    const series = buildTimeSeries(sampleSheets, 'day')
    expect(series).toEqual([
      { period: '2026-12-01', collection: 12000, expense: 6655, balance: 5345 },
    ])

    const breakdown = buildExpenseBreakdown(sampleSheets, 2500, 300, 1000, 500)
    expect(breakdown.find((c) => c.category === 'Custom Items')?.amount).toBe(100)
    expect(breakdown.find((c) => c.category === 'Mechanical & Labor')?.amount).toBe(2800)

    const csv = generateProfitabilityCsv([
      {
        busId: 'b1',
        registrationNumber: 'KL07AB1234',
        busName: 'Sreedevi, Travels',
        sheetsCount: 1,
        collection: 12000,
        batha: 2200,
        sheetExpense: 6655,
        sheetBalance: 5345,
        mechanicalCost: 2500,
        tyreModuleCost: 0,
        nonMechanicalCost: 300,
        taxPaidCost: 1000,
        insurancePremiumCost: 500,
        overheadsTotal: 4300,
        netProfit: 1045,
      },
    ])
    expect(csv).toContain('"Sreedevi, Travels"')
    expect(csv).toContain('1045')
  })

  it('AdminAnalyticsPage renders aggregate counts only', async () => {
    render(<AdminAnalyticsPage />)
    expect(await screen.findByText('190')).toBeInTheDocument()
    expect(screen.getByText('14')).toBeInTheDocument()
    expect(screen.getByText('45')).toBeInTheDocument()
  })
})
