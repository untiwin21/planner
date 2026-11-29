export type ActivityInterval = {
  id: string
  device: string
  start: number
  end: number
  source: 'chrome' | 'windows' | 'idle'
  label: string
}

export const ACTIVITY_KEY = 'planr-activity-v1'
export const EMPTY_ACTIVITY: ActivityInterval[] = []

export function parseActivities(data: unknown): ActivityInterval[] {
  const value = data as { version?: number; intervals?: ActivityInterval[] } | null
  if (value?.version !== 1 || !Array.isArray(value.intervals) || value.intervals.length > 40_000) {
    throw new Error('올바른 활동 요약 파일을 선택해 주세요.')
  }
  return value.intervals.map(item => {
    if (!item || typeof item.id !== 'string' || !item.id || item.id.length > 100 ||
      typeof item.device !== 'string' || !item.device || item.device.length > 100 ||
      !Number.isSafeInteger(item.start) || !Number.isSafeInteger(item.end) ||
      item.start < 0 || item.end > 8_640_000_000_000_000 || item.end <= item.start ||
      !['chrome', 'windows', 'idle'].includes(item.source) ||
      typeof item.label !== 'string' || !item.label.trim() || item.label.length > 100 ||
      (item.source === 'chrome' && !/^[a-z\d.-]+$/i.test(item.label))) {
      throw new Error('활동 파일에 잘못된 구간이 있습니다.')
    }
    const { id, device, start, end, source, label } = item
    return { id, device, start, end, source, label }
  })
}

const keyFor = (item: ActivityInterval) => JSON.stringify([item.device, item.id])

export function mergeActivities(current: ActivityInterval[], incoming: ActivityInterval[]) {
  const result = new Map(current.map(item => [keyFor(item), item]))
  for (const item of incoming) {
    const key = keyFor(item)
    const existing = result.get(key)
    if (!existing || item.end > existing.end) result.set(key, item)
  }
  return [...result.values()]
}

export function dayActivity(intervals: ActivityInterval[], date: string) {
  const dayStart = Date.parse(date + 'T00:00:00+09:00')
  const dayEnd = dayStart + 86_400_000
  const matches = intervals.filter(row => row.start < dayEnd && row.end > dayStart)
  const spans = matches.map(row => ({ ...row, start: Math.max(dayStart, row.start), end: Math.min(dayEnd, row.end) }))
    .sort((a, b) => a.start - b.start || a.end - b.end)
  let knownUntil = dayStart
  let activeUntil = dayStart
  let observed = 0
  let active = 0
  for (const row of spans) {
    observed += Math.max(0, row.end - Math.max(knownUntil, row.start))
    knownUntil = Math.max(row.end, knownUntil)
    if (row.source !== 'idle') {
      active += Math.max(0, row.end - Math.max(activeUntil, row.start))
      activeUntil = Math.max(row.end, activeUntil)
    }
  }
  return { spans, observed, active }
}

function activitySlices(spans: ActivityInterval[], accept: (start: number, end: number, rows: ActivityInterval[]) => void) {
  const events = spans.flatMap((row, index) => [
    { at: row.start, opens: true, index },
    { at: row.end, opens: false, index },
  ]).sort((a, b) => a.at - b.at)
  const open = new Set<number>()
  let previous = events[0]?.at ?? 0
  for (const event of events) {
    const { at, opens, index } = event
    if (at > previous && open.size) {
      const rows = [...open].map(id => spans[id])
      const chromeDevices = new Set(rows.filter(row => row.source === 'chrome').map(row => row.device))
      const active = rows.filter(row => row.source === 'chrome' || (row.source === 'windows' && !chromeDevices.has(row.device)))
      accept(previous, at, active)
    }
    if (opens) open.add(index)
    else open.delete(index)
    previous = at
  }
}

export function timelineActivity(spans: ActivityInterval[]) {
  const timeline: Array<{ start: number; end: number; labels: string[] }> = []
  activitySlices(spans, (start, end, active) => {
    const labels = active.length ? [...new Set(active.map(row => row.label))].sort() : ['자리 비움']
    const last = timeline.at(-1)
    if (last?.end === start && last.labels.join('\u0000') === labels.join('\u0000')) last.end = end
    else timeline.push({ start, end, labels })
  })
  return timeline
}

export function activityBreakdown(rows: ActivityInterval[], date: string) {
  const start = Date.parse(date + 'T00:00:00+09:00')
  const { spans, observed } = dayActivity(rows, date)
  const byKind = { chrome: new Map<string, number>(), windows: new Map<string, number>() }
  const hourly = Array.from({ length: 24 }, () => ({ browser: 0, program: 0, parallel: 0, idle: 0 }))
  activitySlices(spans, (left, right, current) => {
    const unique = new Set(current.map(row => JSON.stringify([row.source, row.label])))
    for (const name of unique) {
      const [source, label] = JSON.parse(name) as ['chrome' | 'windows', string]
      const tally = byKind[source]
      tally.set(label, (tally.get(label) ?? 0) + right - left)
    }
    const browser = current.some(row => row.source === 'chrome')
    const program = current.some(row => row.source === 'windows')
    const category = browser && program ? 'parallel' : browser ? 'browser' : program ? 'program' : 'idle'
    const firstHour = Math.floor((left - start) / 3_600_000)
    const finalHour = Math.floor((right - 1 - start) / 3_600_000)
    for (let hour = firstHour; hour <= finalHour; hour++) {
      const hourStart = start + hour * 3_600_000
      hourly[hour][category] += Math.min(right, hourStart + 3_600_000) - Math.max(left, hourStart)
    }
  })
  const sorted = (map: Map<string, number>) =>
    [...map].map(([label, milliseconds]) => ({ label, minutes: Math.round(milliseconds / 60_000) }))
      .sort((a, b) => b.minutes - a.minutes || a.label.localeCompare(b.label))
  return {
    sites: sorted(byKind.chrome),
    programs: sorted(byKind.windows),
    hours: hourly.map(hour => Object.fromEntries(Object.entries(hour)
      .map(([kind, duration]) => [kind, Math.round(duration / 60_000)]))),
    unmeasuredMinutes: Math.round((86_400_000 - observed) / 60_000),
  }
}
