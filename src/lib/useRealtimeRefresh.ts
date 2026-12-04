import { useEffect } from 'react'
import { supabase } from './supabase'

/**
 * Triggers `onRefresh` when Supabase Realtime detects changes on core tables
 * or when the browser tab regains focus, keeping phone & laptop views in sync.
 */
export function useRealtimeRefresh(
  channelKey: string,
  enabled: boolean,
  onRefresh: () => void
) {
  useEffect(() => {
    if (!enabled) return

    const channel = supabase
      .channel(`sync-${channelKey}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'daily_sheets' },
        () => onRefresh()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'bus_tax_records' },
        () => onRefresh()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'bus_insurance' },
        () => onRefresh()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'bus_tyres' },
        () => onRefresh()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'mechanical_works' },
        () => onRefresh()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'non_mechanical_labor' },
        () => onRefresh()
      )
      .subscribe()

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        onRefresh()
      }
    }
    document.addEventListener('visibilitychange', handleVisibility)

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility)
      void supabase.removeChannel(channel)
    }
  }, [channelKey, enabled, onRefresh])
}
