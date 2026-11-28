'use client'

import { useCallback, useEffect } from 'react'
import { useUserId } from '@/context/UserContext'
import { supabase } from '@/lib/supabase'
import { kstDate, type MinutesRecord } from '@/lib/activitySummary'
import { ACTIVITY_KEY, EMPTY_ACTIVITY, mergeActivities, parseActivities, type ActivityInterval } from './activity'
import { useDeviceRecords } from './useDeviceRecords'

function summarize(rows: ActivityInterval[], now: number): MinutesRecord[] {
  if (!rows.length) return []
  const minutes = new Map<string, Uint8Array>()
  const end = Math.ceil(now / 60000)
  for (const row of rows) {
    const start = Math.max(end - 7 * 1440, Math.floor(row.start / 60000))
    const stop = Math.min(end, Math.ceil(row.end / 60000))
    for (let minute = start; minute < stop; minute++) {
      const korea = minute + 9 * 60
      const date = new Date(korea * 60000).toISOString().slice(0, 10)
      const bucket = minutes.get(date) ?? new Uint8Array(1440)
      const slot = korea % 1440
      bucket[slot] = Math.max(bucket[slot], row.source === 'idle' ? 1 : 2)
      minutes.set(date, bucket)
    }
  }
  return [...minutes].map(([date, bucket]) => ({ date, device: rows[0].device, minutes: bucket.join('') }))
}

export function ActivitySync() {
  const userId = useUserId()
  const { ready, change } = useDeviceRecords(`${ACTIVITY_KEY}:${userId}`, EMPTY_ACTIVITY)
  const begin = useCallback((force = false) => {
    if (!ready || !userId || !supabase || location.hostname !== 'planner-kappa-two.vercel.app') return
    const client = supabase
    let releasing = false
    const day = kstDate()
    const key = `planr-activity-sync:${userId}`
    try { if (!force && localStorage.getItem(key) === day) return } catch { return }
    const nonce = crypto.randomUUID()
    const timer = window.setTimeout(() => window.removeEventListener('message', receive), 4000)
    async function receive(event: MessageEvent) {
      if (releasing || event.source !== window || event.origin !== location.origin ||
          event.data?.type !== 'planr:activity:result' || event.data?.nonce !== nonce) return
      releasing = true
      window.clearTimeout(timer)
      window.removeEventListener('message', receive)
      try {
        const rows = parseActivities({ version: 1, intervals: event.data.intervals })
        if (!rows.length || rows.some(row => row.device !== rows[0].device)) return
        const { data } = await client.auth.getSession()
        if (data.session?.user.id !== userId) return
        const metrics = summarize(rows, Date.now())
        if (!metrics.length) return
        const reply = await fetch('/api/personal/activity', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session.access_token}` },
          body: JSON.stringify(metrics),
        })
        if (!reply.ok || !(await reply.json()).saved) return
        if (change(current => mergeActivities(current, rows))) {
          localStorage.setItem(key, day)
          window.dispatchEvent(new CustomEvent('planr:activity:saved', { detail: rows.length }))
        }
      } catch {
        // Verify again on the next page visit or explicit refresh.
      }
    }
    window.addEventListener('message', receive)
    window.postMessage({ type: 'planr:activity:request', nonce }, location.origin)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('message', receive)
    }
  }, [ready, userId, change])

  useEffect(() => {
    let cleanup: (() => void) | undefined
    const sync = (force = false) => { cleanup?.(); cleanup = begin(force) }
    const timer = window.setTimeout(() => sync(), 650)
    const visible = () => { if (document.visibilityState === 'visible') sync() }
    const manual = () => sync(true)
    document.addEventListener('visibilitychange', visible)
    window.addEventListener('planr:activity:manual', manual)
    return () => {
      window.clearTimeout(timer)
      cleanup?.()
      document.removeEventListener('visibilitychange', visible)
      window.removeEventListener('planr:activity:manual', manual)
    }
  }, [begin])

  return null
}
