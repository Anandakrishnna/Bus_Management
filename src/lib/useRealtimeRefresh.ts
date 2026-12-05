import { useEffect } from 'react'
import { supabase } from './supabase'

/**
 * Triggers `onRefresh` (debounced 250ms) when Supabase Realtime detects changes
 * on core tables or when the browser tab regains focus.
 */
export function useRealtimeRefresh(
  channelKey: string,
  enabled: boolean,
  onRefresh: () => void
) {
  useEffect(() => {
    if (!enabled || typeof supabase.channel !== 'function') return

    let timeoutId: number | undefined
    const scheduleRefresh = () => {
      if (timeoutId !== undefined) window.clearTimeout(timeoutId)
      timeoutId = window.setTimeout(() => {
        onRefresh()
      }, 250)
    }

    const channel = supabase
      .channel(`sync-${channelKey}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'daily_sheets' },
        scheduleRefresh
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'bus_tax_records' },
        scheduleRefresh
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'bus_insurance' },
        scheduleRefresh
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'bus_tyres' },
        scheduleRefresh
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'bus_tyre_cases' },
        scheduleRefresh
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'bus_tyre_positions' },
        scheduleRefresh
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'mechanical_works' },
        scheduleRefresh
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'non_mechanical_labor' },
        scheduleRefresh
      )
      .subscribe()

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        scheduleRefresh()
      }
    }
    document.addEventListener('visibilitychange', handleVisibility)

    return () => {
      if (timeoutId !== undefined) window.clearTimeout(timeoutId)
      document.removeEventListener('visibilitychange', handleVisibility)
      void supabase.removeChannel(channel)
    }
  }, [channelKey, enabled, onRefresh])
}
