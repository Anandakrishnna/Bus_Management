import { supabase } from './supabase'
import { reportAppError } from './errorLogger'
import type { DailySheetCustomField } from '../types/database'

export interface SaveSheetPayload {
  sheetId: string | null
  busId: string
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
  customFields: Pick<DailySheetCustomField, 'label' | 'amount'>[]
}

export class DuplicateSheetDateError extends Error {
  existingSheetId: string

  constructor(existingSheetId: string) {
    super('A daily sheet already exists for this bus and date.')
    this.name = 'DuplicateSheetDateError'
    this.existingSheetId = existingSheetId
  }
}

export async function saveDailySheet(payload: SaveSheetPayload): Promise<string> {
  const cleanCustomFields = payload.customFields
    .filter((item) => item.label.trim() !== '')
    .map((item) => ({
      label: item.label.trim(),
      amount: Number(item.amount) || 0,
    }))

  const { data, error } = await supabase.rpc('save_daily_sheet', {
    p_sheet_id: payload.sheetId,
    p_bus_id: payload.busId,
    p_sheet_date: payload.sheetDate,
    p_driver_name: payload.driverName || null,
    p_conductor_name: payload.conductorName || null,
    p_cleaner_name: payload.cleanerName || null,
    p_driver_wage: payload.driverWage,
    p_conductor_wage: payload.conductorWage,
    p_cleaner_wage: payload.cleanerWage,
    p_diesel: payload.diesel,
    p_oil_grease: payload.oilGrease,
    p_tyre: payload.tyre,
    p_spare_parts: payload.spareParts,
    p_workshop: payload.workshop,
    p_stand_fee: payload.standFee,
    p_washing: payload.washing,
    p_others_amount: payload.othersAmount,
    p_others_note: payload.othersNote || null,
    p_collection: payload.collection,
    p_custom_fields: cleanCustomFields,
  })

  if (!error && data) {
    return String(data)
  }

  if (error?.message?.includes('DUPLICATE_SHEET_DATE:')) {
    const existingId = error.message.split('DUPLICATE_SHEET_DATE:')[1]?.trim() ?? ''
    throw new DuplicateSheetDateError(existingId)
  }

  // Fallback to RLS-enforced table writes if save_daily_sheet RPC is not yet installed
  const isMissingRpc =
    error?.code === 'PGRST202' ||
    error?.message?.toLowerCase().includes('could not find the function')

  if (!isMissingRpc) {
    void reportAppError({
      context: 'save_daily_sheet',
      code: error?.code,
      message: error?.message || 'Failed to save daily sheet',
    })
    throw new Error(error?.message || 'Failed to save daily sheet')
  }

  return saveDailySheetViaTables(payload, cleanCustomFields)
}

async function saveDailySheetViaTables(
  payload: SaveSheetPayload,
  cleanCustomFields: { label: string; amount: number }[]
): Promise<string> {
  if (!payload.sheetId) {
    const { data: existing } = await supabase
      .from('daily_sheets')
      .select('id')
      .eq('bus_id', payload.busId)
      .eq('sheet_date', payload.sheetDate)
      .maybeSingle()

    if (existing?.id) {
      throw new DuplicateSheetDateError(String(existing.id))
    }

    const { data: inserted, error: insertError } = await supabase
      .from('daily_sheets')
      .insert({
        bus_id: payload.busId,
        sheet_date: payload.sheetDate,
        driver_name: payload.driverName.trim() || null,
        conductor_name: payload.conductorName.trim() || null,
        cleaner_name: payload.cleanerName.trim() || null,
        driver_wage: payload.driverWage,
        conductor_wage: payload.conductorWage,
        cleaner_wage: payload.cleanerWage,
        diesel: payload.diesel,
        oil_grease: payload.oilGrease,
        tyre: payload.tyre,
        spare_parts: payload.spareParts,
        workshop: payload.workshop,
        stand_fee: payload.standFee,
        washing: payload.washing,
        others_amount: payload.othersAmount,
        others_note: payload.othersNote.trim() || null,
        collection: payload.collection,
      })
      .select('id')
      .single()

    if (insertError) {
      if (insertError.code === '23505') {
        const { data: conflict } = await supabase
          .from('daily_sheets')
          .select('id')
          .eq('bus_id', payload.busId)
          .eq('sheet_date', payload.sheetDate)
          .maybeSingle()
        throw new DuplicateSheetDateError(String(conflict?.id ?? ''))
      }
      throw new Error(insertError.message)
    }

    const savedId = String(inserted.id)
    if (cleanCustomFields.length > 0) {
      const { error: cfError } = await supabase
        .from('daily_sheet_custom_fields')
        .insert(cleanCustomFields.map((c) => ({ sheet_id: savedId, ...c })))
      if (cfError) throw new Error(cfError.message)
    }
    return savedId
  }

  const { error: updateError } = await supabase
    .from('daily_sheets')
    .update({
      sheet_date: payload.sheetDate,
      driver_name: payload.driverName.trim() || null,
      conductor_name: payload.conductorName.trim() || null,
      cleaner_name: payload.cleanerName.trim() || null,
      driver_wage: payload.driverWage,
      conductor_wage: payload.conductorWage,
      cleaner_wage: payload.cleanerWage,
      diesel: payload.diesel,
      oil_grease: payload.oilGrease,
      tyre: payload.tyre,
      spare_parts: payload.spareParts,
      workshop: payload.workshop,
      stand_fee: payload.standFee,
      washing: payload.washing,
      others_amount: payload.othersAmount,
      others_note: payload.othersNote.trim() || null,
      collection: payload.collection,
    })
    .eq('id', payload.sheetId)
    .eq('bus_id', payload.busId)

  if (updateError) {
    if (updateError.code === '23505') {
      const { data: conflict } = await supabase
        .from('daily_sheets')
        .select('id')
        .eq('bus_id', payload.busId)
        .eq('sheet_date', payload.sheetDate)
        .maybeSingle()
      throw new DuplicateSheetDateError(String(conflict?.id ?? ''))
    }
    throw new Error(updateError.message)
  }

  const { error: delError } = await supabase
    .from('daily_sheet_custom_fields')
    .delete()
    .eq('sheet_id', payload.sheetId)

  if (delError) throw new Error(delError.message)

  if (cleanCustomFields.length > 0) {
    const { error: insError } = await supabase
      .from('daily_sheet_custom_fields')
      .insert(cleanCustomFields.map((c) => ({ sheet_id: payload.sheetId!, ...c })))
    if (insError) throw new Error(insError.message)
  }

  return payload.sheetId
}
