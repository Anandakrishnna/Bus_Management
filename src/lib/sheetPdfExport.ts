import { formatDisplayDate } from './format'
import { computeMechanicalTotal } from './businessModules'
import { isResoleCase } from './tyreLifecycle'
import type {
  Bus,
  BusBreakExpense,
  BusInsurance,
  BusTaxRecord,
  BusTyre,
  BusTyreCase,
  DailySheetComputed,
  DailySheetCustomField,
  MechanicalWork,
  NonMechanicalLabor,
} from '../types/database'

function round2(n: number): number {
  return Math.round((Number.isFinite(n) ? n : 0) * 100) / 100
}

/**
 * Built-in PDF fonts (Helvetica) lack the ₹ glyph, so use "Rs." for clean universal rendering.
 */
export function formatPdfINR(amount: number): string {
  const clean = round2(amount)
  const sign = clean < 0 ? '-' : ''
  const formatted = Math.abs(clean).toLocaleString('en-IN', {
    minimumFractionDigits: clean % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })
  return `${sign}Rs. ${formatted}`
}

export interface SingleSheetPdfInput {
  bus: Pick<Bus, 'registration_number' | 'name' | 'route'>
  sheetDate: string
  driverName: string
  conductorName: string
  cleanerName: string
  driverWage: number
  conductorWage: number
  cleanerWage: number
  diesel: number
  oilGrease: number
  tyre: number
  spareParts: number
  workshop: number
  standFee: number
  washing: number
  othersAmount: number
  othersNote: string
  collection: number
  batha: number
  expense: number
  balance: number
  customFields: Array<Pick<DailySheetCustomField, 'label' | 'amount'>>
}

export interface MonthlySheetsPdfInput {
  bus: Pick<Bus, 'registration_number' | 'name' | 'route'>
  yearMonth: string
  sheets: DailySheetComputed[]
  customFieldsBySheet: Record<string, DailySheetCustomField[]>
  mechanicalWorks?: MechanicalWork[]
  nonMechanicalLabor?: NonMechanicalLabor[]
  taxRecords?: BusTaxRecord[]
  insurancePolicies?: BusInsurance[]
  tyreResoles?: BusTyreCase[]
  tyrePurchases?: BusTyre[]
  breakExpenses?: BusBreakExpense[]
}

export function buildSingleSheetPdfRows(input: SingleSheetPdfInput): Array<[string, string]> {
  const rows: Array<[string, string]> = [
    ['Driver Wage', formatPdfINR(input.driverWage)],
    ['Conductor Wage', formatPdfINR(input.conductorWage)],
    ['Cleaner Wage', formatPdfINR(input.cleanerWage)],
    ['Batha Subtotal', formatPdfINR(input.batha)],
    ['Diesel', formatPdfINR(input.diesel)],
    ['Oil / Grease', formatPdfINR(input.oilGrease)],
    ['Tyre (Daily Sheet)', formatPdfINR(input.tyre)],
    ['Spare Parts', formatPdfINR(input.spareParts)],
    ['Workshop', formatPdfINR(input.workshop)],
    ['Stand Fee', formatPdfINR(input.standFee)],
    ['Washing', formatPdfINR(input.washing)],
    [
      input.othersNote.trim() ? `Others (${input.othersNote.trim()})` : 'Others',
      formatPdfINR(input.othersAmount),
    ],
  ]

  for (const cf of input.customFields) {
    if (!cf.label.trim() && (Number(cf.amount) || 0) === 0) continue
    rows.push([`Extra: ${cf.label.trim() || 'Item'}`, formatPdfINR(Number(cf.amount) || 0)])
  }

  return rows
}

export async function downloadSingleSheetPdf(input: SingleSheetPdfInput): Promise<void> {
  const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ])

  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' })
  const pageWidth = doc.internal.pageSize.getWidth()

  // Dark Pine Header Band
  doc.setFillColor(13, 38, 33)
  doc.rect(0, 0, pageWidth, 74, 'F')
  doc.setTextColor(255, 255, 255)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(16)
  doc.text('BusBase — Daily Collection Sheet', 40, 32)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(10)
  doc.setTextColor(203, 214, 209)
  const busMeta = [
    input.bus.registration_number,
    input.bus.name,
    input.bus.route,
  ]
    .filter(Boolean)
    .join('  |  ')
  doc.text(busMeta, 40, 52)

  // Metadata Strip
  doc.setTextColor(13, 38, 33)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(11)
  doc.text(`Date: ${formatDisplayDate(input.sheetDate)}`, 40, 100)

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(10)
  doc.setTextColor(70, 90, 83)
  const crew = [
    `Driver: ${input.driverName.trim() || '-'}`,
    `Conductor: ${input.conductorName.trim() || '-'}`,
    `Cleaner: ${input.cleanerName.trim() || '-'}`,
  ].join('   |   ')
  doc.text(crew, 40, 118)

  // Summary Boxes
  const summaryCards = [
    { label: 'COLLECTION', value: formatPdfINR(input.collection) },
    { label: 'BATHA', value: formatPdfINR(input.batha) },
    { label: 'TOTAL EXPENSE', value: formatPdfINR(input.expense) },
    { label: 'BALANCE', value: formatPdfINR(input.balance) },
  ]
  const cardGap = 10
  const cardW = (pageWidth - 80 - cardGap * 3) / 4
  summaryCards.forEach((card, idx) => {
    const x = 40 + idx * (cardW + cardGap)
    doc.setFillColor(244, 247, 246)
    doc.setDrawColor(226, 233, 230)
    doc.roundedRect(x, 134, cardW, 46, 4, 4, 'FD')
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(7.5)
    doc.setTextColor(96, 116, 109)
    doc.text(card.label, x + 10, 150)
    doc.setFontSize(11)
    if (card.label === 'BALANCE' && input.balance < 0) {
      doc.setTextColor(185, 28, 28)
    } else if (card.label === 'BALANCE') {
      doc.setTextColor(4, 120, 87)
    } else {
      doc.setTextColor(13, 38, 33)
    }
    doc.text(card.value, x + 10, 168)
  })

  // Breakdown Table
  const rows = buildSingleSheetPdfRows(input)
  autoTable(doc, {
    startY: 196,
    margin: { left: 40, right: 40 },
    head: [['Expense / Wage Item', 'Amount']],
    body: rows,
    foot: [
      ['Total Sheet Expense', formatPdfINR(input.expense)],
      ['Collection (Total Fare)', formatPdfINR(input.collection)],
      ['Net Sheet Balance', formatPdfINR(input.balance)],
    ],
    theme: 'grid',
    headStyles: { fillColor: [13, 38, 33], textColor: 255, fontSize: 9.5 },
    footStyles: { fillColor: [235, 241, 238], textColor: [13, 38, 33], fontStyle: 'bold', fontSize: 9.5 },
    styles: { fontSize: 9, cellPadding: 6, textColor: [13, 38, 33] },
    columnStyles: {
      1: { halign: 'right', fontStyle: 'bold' },
    },
    didParseCell: (hookData) => {
      if (hookData.section === 'body' && hookData.row.index === 3) {
        hookData.cell.styles.fillColor = [244, 247, 246]
        hookData.cell.styles.fontStyle = 'bold'
      }
    },
  })

  const safeReg = input.bus.registration_number.replace(/[^A-Za-z0-9_-]/g, '')
  doc.save(`Bus_${safeReg}_Sheet_${input.sheetDate}.pdf`)
}

export async function downloadMonthlySheetsPdf(input: MonthlySheetsPdfInput): Promise<void> {
  const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ])

  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' })
  const pageWidth = doc.internal.pageSize.getWidth()

  const sortedSheets = [...input.sheets].sort((a, b) => a.sheet_date.localeCompare(b.sheet_date))

  let totalCollection = 0
  let totalBatha = 0
  let totalDiesel = 0
  let totalMaint = 0
  let totalMisc = 0
  let totalCustom = 0
  let totalExpense = 0
  let totalBalance = 0

  const bodyRows = sortedSheets.map((s) => {
    const customList = input.customFieldsBySheet[s.id] ?? []
    const customSum = round2(customList.reduce((acc, c) => acc + (Number(c.amount) || 0), 0))
    const batha = Number(s.batha) || 0
    const diesel = Number(s.diesel) || 0
    const maint = round2(
      (Number(s.tyre) || 0) + (Number(s.spare_parts) || 0) + (Number(s.workshop) || 0)
    )
    const misc = round2(
      (Number(s.stand_fee) || 0) + (Number(s.washing) || 0) + (Number(s.others_amount) || 0)
    )
    const exp = Number(s.expense) || 0
    const col = Number(s.collection) || 0
    const bal = Number(s.balance) || 0

    totalCollection = round2(totalCollection + col)
    totalBatha = round2(totalBatha + batha)
    totalDiesel = round2(totalDiesel + diesel)
    totalMaint = round2(totalMaint + maint)
    totalMisc = round2(totalMisc + misc)
    totalCustom = round2(totalCustom + customSum)
    totalExpense = round2(totalExpense + exp)
    totalBalance = round2(totalBalance + bal)

    const crew = [s.driver_name, s.conductor_name].filter(Boolean).join(' / ') || '-'
    return [
      formatDisplayDate(s.sheet_date),
      crew,
      formatPdfINR(batha),
      formatPdfINR(diesel),
      formatPdfINR(maint),
      formatPdfINR(misc),
      formatPdfINR(customSum),
      formatPdfINR(exp),
      formatPdfINR(col),
      formatPdfINR(bal),
    ]
  })

  // Header Band
  doc.setFillColor(13, 38, 33)
  doc.rect(0, 0, pageWidth, 68, 'F')
  doc.setTextColor(255, 255, 255)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(15)
  doc.text(`BusBase — Collection Sheets (${input.yearMonth})`, 36, 30)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(10)
  doc.setTextColor(203, 214, 209)
  const busMeta = [
    input.bus.registration_number,
    input.bus.name,
    input.bus.route,
    `${sortedSheets.length} sheets logged`,
  ]
    .filter(Boolean)
    .join('  |  ')
  doc.text(busMeta, 36, 49)

  // Daily Sheets Table
  autoTable(doc, {
    startY: 84,
    margin: { left: 36, right: 36 },
    head: [
      [
        'Date',
        'Crew',
        'Batha',
        'Diesel',
        'Tyre/Spares/Wshop',
        'Stand/Wash/Other',
        'Extra',
        'Sheet Exp',
        'Collection',
        'Balance',
      ],
    ],
    body: bodyRows.length > 0 ? bodyRows : [['No sheets logged for this month', '-', '-', '-', '-', '-', '-', '-', '-', '-']],
    foot: [
      [
        'TOTAL',
        `${sortedSheets.length} days`,
        formatPdfINR(totalBatha),
        formatPdfINR(totalDiesel),
        formatPdfINR(totalMaint),
        formatPdfINR(totalMisc),
        formatPdfINR(totalCustom),
        formatPdfINR(totalExpense),
        formatPdfINR(totalCollection),
        formatPdfINR(totalBalance),
      ],
    ],
    theme: 'grid',
    headStyles: { fillColor: [13, 38, 33], textColor: 255, fontSize: 8 },
    footStyles: { fillColor: [235, 241, 238], textColor: [13, 38, 33], fontStyle: 'bold', fontSize: 8 },
    styles: { fontSize: 8, cellPadding: 5, textColor: [13, 38, 33] },
    columnStyles: {
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right' },
      6: { halign: 'right' },
      7: { halign: 'right' },
      8: { halign: 'right' },
      9: { halign: 'right', fontStyle: 'bold' },
    },
  })

  // Optional Monthly Deductions table if full module bundle was provided (e.g. from BusSettingsPage)
  const hasModules =
    input.mechanicalWorks ||
    input.nonMechanicalLabor ||
    input.taxRecords ||
    input.insurancePolicies ||
    input.tyreResoles ||
    input.tyrePurchases ||
    input.breakExpenses

  if (hasModules) {
    const mechTotal = round2(
      (input.mechanicalWorks ?? []).reduce(
        (sum, m) => sum + computeMechanicalTotal(Number(m.part_cost), Number(m.labor_cost)),
        0
      )
    )
    const laborTotal = round2(
      (input.nonMechanicalLabor ?? []).reduce((sum, l) => sum + (Number(l.cost) || 0), 0)
    )
    const taxTotal = round2(
      (input.taxRecords ?? [])
        .filter((t) => t.status === 'paid')
        .reduce((sum, t) => sum + (Number(t.amount) || 0), 0)
    )
    const insTotal = round2(
      (input.insurancePolicies ?? []).reduce(
        (sum, ins) => sum + (Number(ins.premium_amount) || 0),
        0
      )
    )
    const tyreTotal = round2(
      (input.tyrePurchases ?? []).reduce((sum, t) => sum + (Number(t.purchase_amount) || 0), 0) +
        (input.tyreResoles ?? [])
          .filter((c) => isResoleCase(c))
          .reduce((sum, c) => sum + (Number(c.amount) || 0), 0)
    )
    const breakTotal = round2(
      (input.breakExpenses ?? []).reduce((sum, b) => sum + (Number(b.amount) || 0), 0)
    )
    const totalDeductions = round2(
      mechTotal + laborTotal + taxTotal + insTotal + tyreTotal + breakTotal
    )
    const finalNet = round2(totalBalance - totalDeductions)

    const prevEndY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 260
    autoTable(doc, {
      startY: prevEndY + 18,
      margin: { left: 36, right: 36 },
      head: [['Monthly Deductions & Net Profit Summary', 'Amount']],
      body: [
        ['Whole Collection Balance (from Daily Sheets)', formatPdfINR(totalBalance)],
        ['Less: Mechanical Service Works', formatPdfINR(-mechTotal)],
        ['Less: Tyre Purchases & Resoles', formatPdfINR(-tyreTotal)],
        ['Less: Non-Mechanical Expenses', formatPdfINR(-laborTotal)],
        ['Less: Break Work & Shop Expenses', formatPdfINR(-breakTotal)],
        ['Less: Quarterly Tax Paid', formatPdfINR(-taxTotal)],
        ['Less: Insurance Premium', formatPdfINR(-insTotal)],
      ],
      foot: [['Final Net Balance (Profit)', formatPdfINR(finalNet)]],
      theme: 'grid',
      headStyles: { fillColor: [13, 38, 33], textColor: 255, fontSize: 8.5 },
      footStyles: { fillColor: [235, 241, 238], textColor: [13, 38, 33], fontStyle: 'bold', fontSize: 9 },
      styles: { fontSize: 8.5, cellPadding: 5, textColor: [13, 38, 33] },
      columnStyles: { 1: { halign: 'right', fontStyle: 'bold' } },
    })
  }

  const safeReg = input.bus.registration_number.replace(/[^A-Za-z0-9_-]/g, '')
  doc.save(`Bus_${safeReg}_Sheets_${input.yearMonth}.pdf`)
}
