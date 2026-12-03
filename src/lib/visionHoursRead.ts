import { fetchCategories, legacyTasksFor, readRows } from './plannerQueries'
const { day, summarizeHours, taskOptions } = require('./visionHours.cjs')

type Goal = { id: string; categoryIds: string[]; taskIds: string[] }
const kstDay = (now: number) => new Date(now + 9 * 3600000).toISOString().slice(0, 10)

async function readDays(db: any, owner: string, from: string | null, to: string) {
  const rows = await readRows(() => {
    const query = db.from('day_entries').select('id,date,tasks:meta->_tasks').eq('user_id', owner).lte('date', to)
    return from ? query.gte('date', from) : query
  })
  const legacy = await legacyTasksFor(owner, 'day_id', rows.filter(row => row.tasks == null).map(row => row.id), db)
  const byDay = new Map<string, any[]>()
  for (const task of legacy) {
    if (!byDay.has(task.day_id)) byDay.set(task.day_id, [])
    byDay.get(task.day_id)!.push(task)
  }
  return rows.map(row => ({ date: row.date, tasks: row.tasks ?? byDay.get(row.id) ?? [] }))
}

export async function readHoursSummary(db: any, owner: string, goals: Goal[], now = Date.now()) {
  const asOf = kstDay(now)
  const [cats, days] = await Promise.all([
    fetchCategories(owner, db),
    goals.some(goal => goal.categoryIds.length || goal.taskIds.length) ? readDays(db, owner, null, asOf) : []
  ])
  const categories = cats.filter((cat: any) => typeof cat.id === 'string' && typeof cat.name === 'string' &&
    !['schedule', 'deadline'].includes(cat.id)).map(({ id, name }: any) => ({ id, name }))
  const ids = new Set(goals.flatMap(goal => goal.taskIds))
  const linkedTasks = new Map<string, string>()
  for (const { tasks } of days) {
    for (const task of tasks) {
      if (ids.has(task.id)) linkedTasks.set(task.id, String(task.text ?? '할 일').slice(0, 240))
      for (const child of task.subtasks ?? []) {
        if (ids.has(child.id)) linkedTasks.set(child.id, (String(task.text ?? '') + ' / ' + String(child.text ?? '하위 할 일')).slice(0, 240))
      }
    }
  }
  return { asOf, categories, totals: summarizeHours(goals, days, now), linkedTasks: Object.fromEntries(linkedTasks) }
}

export async function readHoursTasks(db: any, owner: string, date: unknown) {
  if (typeof date !== 'string' || !day(date)) throw new Error('Invalid Planner date')
  return taskOptions(await readDays(db, owner, date, date))
}
