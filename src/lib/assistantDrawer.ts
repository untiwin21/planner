import type { DayEntry, Task } from '@/types'
import { eventWindow, shiftDate, validDate, validTime } from './scheduleConflicts'

export type DrawerKind = 'schedule' | 'deadline' | 'task'
export type DrawerDraft = { kind: DrawerKind; date: string; title: string; start: string; end: string }
type Parsed = { draft: DrawerDraft } | { range: { from: string; to: string } }
const datePattern = /^(오늘|내일|모레|\d{4}-\d{2}-\d{2})(?:\s+|$)/
const token = '(?:(?:오전|오후)\\s*)?(?:\\d{1,2}:\\d{2}|\\d{1,2}시(?:\\s*(?:\\d{1,2}분|반))?)'
const timePattern = new RegExp('^('+token+')(?:\\s*(?:~|–|-|부터)\\s*('+token+')(?:까지)?)?(?:\\s+|$)')
export function clock(text: string, inherited?: string): string {
  const match = /^(?:(오전|오후)\s*)?(\d{1,2})(?::(\d{2})|시(?:\s*(?:(\d{1,2})분|(반)))?)$/.exec(text.trim())
  if (!match) throw new Error('시간을 확인해 주세요.')
  const [, period, hours, a, b, half] = match
  let hour = Number(hours)
  const meridian = period ?? (text.includes('시') ? inherited : undefined)
  if (!meridian && text.includes('시') && hour >= 1 && hour <= 12) throw new Error('오전·오후를 적거나 24시간제(예: 15:00)를 사용해 주세요.')
  if (meridian) {
    if (hour < 1 || hour > 12) throw new Error('오전·오후 시간은 1시부터 12시까지예요.')
    hour = hour % 12 + (meridian === '오후' ? 12 : 0)
  }
  const value = String(hour).padStart(2, '0') + ':' + String(Number(a ?? b ?? (half ? 30 : 0))).padStart(2, '0')
  if (!validTime(value)) throw new Error('시간을 확인해 주세요.')
  return value
}
export function parseDrawerCommand(raw: string, today: string): Parsed {
  const input = raw.trim().replace(/\s+/g, ' ')
  const week = /^(이번\s*주|다음\s*주) 일정(?: 조회| 보여줘)?[?]?$/.exec(input)
  if (week) {
    const dow = new Date(today+'T00:00:00Z').getUTCDay()
    const from = shiftDate(today, -((dow + 6) % 7) + (week[1].startsWith('다음') ? 7 : 0))
    return { range: { from, to: shiftDate(from, 6) } }
  }
  const dateMatch = datePattern.exec(input)
  if (!dateMatch) throw new Error('날짜부터 적어 주세요. 예: 내일 14:00~15:00 회의 일정 추가')
  const ds = dateMatch[1]
  const date = ds === '오늘' ? today : ds === '내일' ? shiftDate(today, 1) : ds === '모레' ? shiftDate(today, 2) : ds
  if (!validDate(date)) throw new Error('날짜를 확인해 주세요.')
  let rest = input.slice(dateMatch[0].length)
  if (/^일정(?: 조회| 보여줘)?[?]?$/.test(rest)) return { range: { from: date, to: date } }
  const intent = /\s+(일정|마감|할 일)\s+(추가|등록)(?:해(?:줘)?)?[.!]?$/.exec(rest)
  if (!intent) throw new Error('조회하거나 추가할 종류를 적어 주세요. 예: 오늘 일정 조회 / 내일 제어 복습 할 일 추가')
  const kind = ({ 일정: 'schedule', 마감: 'deadline', '할 일': 'task' } as const)[intent[1] as '일정'|'마감'|'할 일']
  rest = rest.slice(0, intent.index)
  const tm = timePattern.exec(rest)
  const start = tm ? clock(tm[1]) : ''
  const end = tm?.[2] ? clock(tm[2], /오전|오후/.exec(tm[1])?.[0]) : ''
  const title = (tm ? rest.slice(tm[0].length) : rest).trim()
  // A range with a broken/missing endpoint must not degrade to an untimed or
  // start-only event. Treat leftover time syntax as a clarification, not a title.
  const looksLikeTime = /^(?:(?:오전|오후)\s*(?=\d|\s|$)|\d{1,2}(?::|시(?=\s|\d|반|$)))/
  const leftoverRange = /^(?:[~–—〜-]|(?:부터|까지|에서|반|\d{1,2}분)(?:\s|$))/
  const missingMinuteUnit = tm && (tm[2] ?? tm[1]).endsWith('시') && /^\d{1,2}(?:\s|$)/.test(title)
  if ((!tm && looksLikeTime.test(rest)) || (tm && (leftoverRange.test(title) || looksLikeTime.test(title))) || missingMinuteUnit) {
    throw new Error('시간 구간을 확인해 주세요. 예: 오후 1시 반~2시 45분 또는 13:30~14:45')
  }
  if (!title || title.length > 200) throw new Error('제목과 시간을 확인해 주세요.')
  const draft = { kind, date, title, start, end }
  validateDrawerDraft(draft)
  return { draft }
}
export function validateDrawerDraft(d: DrawerDraft) {
  if (!validDate(d.date) || !d.title.trim() || d.title.trim().length > 200) throw new Error('날짜와 제목을 확인해 주세요.')
  if ((d.start && !validTime(d.start)) || (d.end && !validTime(d.end))) throw new Error('시간을 확인해 주세요.')
  if (d.end && (!d.start || d.end <= d.start || d.kind === 'deadline')) throw new Error('종료 시간은 같은 날 시작 이후여야 해요. 마감에는 시각 하나만 적어 주세요.')
  if (d.kind === 'task' && Boolean(d.start) !== Boolean(d.end)) throw new Error('할 일을 시간표에 배치하려면 시작과 종료 시각이 모두 필요해요.')
}
export function minute(t: string) { const [h,m] = t.split(':').map(Number); return h*60+m }
const fmt = (n: number) => [Math.floor(n/60), n%60].map(v=>String(v).padStart(2,'0')).join(':')
export function active(task: Task) { return !task.done && !task.discarded && !task.deleted_at && !task.actual_only }
export function drawerSlots(days: DayEntry[], date: string, duration: number, ignoreId?: string, now = new Date()) {
  const zero = Date.parse(date+'T00:00:00Z') / 60000
  const KST = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(now)
  const today = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(now)
  if (date < today) return { slots: [], incomplete: false }
  let cursor = date === today ? Math.max(540, Math.ceil(minute(KST)/15)*15) : 540
  let incomplete = false
  const blocks = days.flatMap(d=>d.tasks.flatMap(t=>{
    if (!active(t) || t.id === ignoreId || t.category_id === 'deadline' || (!t.fixed && t.category_id !== 'schedule')) return []
    const w = eventWindow(d.date,t)
    if (w) return [w]
    if (d.date === date || d.date === shiftDate(date,-1)) incomplete = true
    return []
  }))
  const slots: {start:string;end:string}[] = []
  for (; cursor + duration <= 1260 && slots.length < 3; cursor += 15) {
    const last = cursor + duration
    if (blocks.some(w=>zero+cursor<w[1] && w[0]<zero+last)) continue
    slots.push({start:fmt(cursor),end:fmt(last)})
    cursor += Math.ceil(duration/15)*15 - 15
  }
  return { slots, incomplete }
}
