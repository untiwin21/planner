import type { DayEntry, ShortGoal } from '@/types'
import { lifeSummary } from './lifeSummary'
import { fetchScheduleDays, hydrateDays, legacyTasksFor, readRows } from './plannerQueries'
import { isStandaloneScheduleCard, scheduleCards, scheduleWeekStart } from './scheduleCards'
import { shiftDate } from './scheduleConflicts'

const kstDay = (now: number) => new Date(now + 9 * 3_600_000).toISOString().slice(0, 10)
export function deskLifeRange(now: number) {
  const monday = scheduleWeekStart(kstDay(now))
  return { from: shiftDate(monday, -7), to: shiftDate(monday, -1) }
}

export function summarizeDeskLife(range: { from: string; to: string }, days: DayEntry[], goals: ShortGoal[]) {
  let sleepDays = 0, sleepMinutes = 0, conditionDays = 0, conditionSum = 0
  let paired = 0, planned = 0, actual = 0
  for (const day of days) {
    if (day.date < range.from || day.date > range.to) continue
    const report = lifeSummary(day, goals)
    if (report.sleep !== null) { sleepDays++; sleepMinutes += report.sleep }
    if (report.condition !== null) { conditionDays++; conditionSum += report.condition }
    if (report.totals) {
      paired += report.comparable
      planned += report.totals.planned
      actual += report.totals.actual
    }
  }
  return {
    ...range,
    sleep: { meanMinutes: sleepDays ? sleepMinutes / sleepDays : null, days: sleepDays },
    condition: { mean: conditionDays ? conditionSum / conditionDays : null, days: conditionDays },
    timeline: { paired, plannedMinutes: paired ? planned : null, actualMinutes: paired ? actual : null },
  }
}

export async function readDeskLife(db: any, owner: string, now = Date.now()) {
  const range = deskLifeRange(now)
  const [rows, goals] = await Promise.all([
    readRows(() => db.from('day_entries')
      .select('id,date,tasks:meta->_tasks,sleep:meta->sleep,condition:meta->condition,linkedGoals:meta->linkedGoalTaskIds,linkedSubs:meta->linkedGoalSubtaskIds')
      .eq('user_id', owner).gte('date', range.from).lte('date', range.to)),
    readRows(() => db.from('short_goals').select('id,date_from,date_to,tasks').eq('user_id', owner).lte('date_from', range.to).gte('date_to', range.from)),
  ])
  const [legacyDays, legacyGoals] = await Promise.all([
    legacyTasksFor(owner, 'day_id', rows.filter(row => row.tasks == null).map(row => row.id), db),
    legacyTasksFor(owner, 'goal_id', goals.filter(goal => !Array.isArray(goal.tasks) || !goal.tasks.length).map(goal => goal.id), db),
  ])
  const days = hydrateDays(rows.map(row => ({
    id: row.id, date: row.date,
    meta: { ...(row.tasks == null ? {} : { _tasks: row.tasks }), sleep: row.sleep,
      condition: row.condition, linkedGoalTaskIds: row.linkedGoals, linkedGoalSubtaskIds: row.linkedSubs },
  })), legacyDays)
  return summarizeDeskLife(range, days, goals.map(goal => ({
    ...goal, tasks: Array.isArray(goal.tasks) && goal.tasks.length ? goal.tasks : legacyGoals.filter(task => task.goal_id === goal.id),
  })))
}

export async function readDeskSchedule(db: any, owner: string, now = Date.now()) {
  const from = kstDay(now), to = shiftDate(from, 6)
  const [days, goals] = await Promise.all([
    fetchScheduleDays(owner, to, db),
    readRows(() => db.from('short_goals').select('id,title,date_from,date_to,categories').eq('user_id', owner).lte('date_from', to)),
  ])
  const counts = { events: 0, deadlines: 0 }
  for (const card of scheduleCards(days, goals.filter(isStandaloneScheduleCard))) {
    if (card.discardedBy || card.from < from || card.from > to ||
        (card.details.timing && card.details.timing !== 'exact')) continue
    counts[card.kind === 'deadline' ? 'deadlines' : 'events']++
  }
  return { from, to, counts }
}

export async function readDeskFeedback(db: any, owner: string, now = Date.now()) {
  const to = kstDay(now)
  const rows = await readRows(() => db.from('day_entries')
    .select('id,date,assistant:meta->assistantReview->>content,legacy:meta->jarvisReview->>content')
    .eq('user_id', owner).gte('date', shiftDate(to, -13)).lte('date', to))
  for (const row of rows.sort((a, b) => b.date.localeCompare(a.date))) {
    const content = row.assistant ?? row.legacy
    if (typeof content === 'string' && content.trim()) return { feedback: { date: row.date, content: content.slice(0, 8000) } }
  }
  return { feedback: null }
}
