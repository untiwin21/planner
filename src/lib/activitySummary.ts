export type MinutesRecord = { date: string; device: string; minutes: string }
const day = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/
const device = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const bits = /^[012]{1440}$/
export const kstDate = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date())
export const activityPrefix = (date: string) => 'activity-v1:' + date + ':'

export function validMinutes(input: unknown, now = Date.now()): input is MinutesRecord {
  if (!input || typeof input !== 'object') return false
  const value = input as MinutesRecord
  const age = now - Date.parse(value.date + 'T00:00:00+09:00')
  return typeof value.date === 'string' && day.test(value.date) && age >= 0 && age < 8 * 86400000 &&
    new Date(Date.parse(value.date + 'T00:00:00Z')).toISOString().slice(0, 10) === value.date &&
    typeof value.device === 'string' && device.test(value.device) && typeof value.minutes === 'string' && bits.test(value.minutes)
}

export function mergeMinutes(a: string, b: string) {
  return [...b].map((value, index) => a[index] > value ? a[index] : value).join('')
}

export function minuteTotals(rows: string[]) {
  const combined = rows.filter(row => bits.test(row)).reduce(mergeMinutes, '0'.repeat(1440))
  const observed = [...combined].filter(ch => ch !== '0').length
  const activeByHour = Array.from({ length: 24 }, (_, hour) =>
    [...combined.slice(hour * 60, (hour + 1) * 60)].filter(ch => ch === '2').length)
  return { observed_minutes: observed, active_minutes: activeByHour.reduce((total, hour) => total + hour, 0), active_minutes_by_hour_kst: activeByHour }
}

export async function readActivityTotals(db: any, owner: string, date: string) {
  const { data, error } = await db.from('weekly_reviews').select('content')
    .eq('user_id', owner).like('week_key', activityPrefix(date) + '%').limit(25)
  if (error) throw new Error('Activity read failed')
  return minuteTotals((data ?? []).map((row: { content: string }) => row.content))
}

export async function persistMinutes(db: any, owner: string, record: MinutesRecord) {
  const key = activityPrefix(record.date) + record.device.toLowerCase()
  for (let retry = 0; retry < 3; retry++) {
    const { data, error } = await db.from('weekly_reviews').select('id,content')
      .eq('user_id', owner).eq('week_key', key).maybeSingle()
    if (error) throw new Error('Activity read failed')
    if (!data) {
      const result = await db.from('weekly_reviews').insert({
        id: crypto.randomUUID(), user_id: owner, week_key: key, content: record.minutes,
      })
      if (!result.error) return
      if (result.error.code === '23505') continue
      throw new Error('Activity insert failed')
    }
    const content = mergeMinutes(data.content, record.minutes)
    if (content === data.content) return
    const result = await db.from('weekly_reviews').update({ content })
      .eq('id', data.id).eq('user_id', owner).eq('content', data.content).select('id')
    if (result.error) throw new Error('Activity write failed')
    if (result.data?.length) return
  }
  throw new Error('Activity changed concurrently')
}
