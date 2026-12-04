import type { DayEntry, ShortGoal } from '@/types'
import { DEADLINE_CAT_ID } from '@/types'
import { actualMinutes, estimatedMinutes, dayTasks } from './weeklyMetrics'

export function lifeSummary(entry: DayEntry | undefined, goals: ShortGoal[] = []) {
  const sleep = entry?.meta.sleep
  const condition = entry?.meta.condition
  const timeline = dayTasks(entry, goals).filter(task => !task.deleted_at && !task.discarded && task.category_id !== DEADLINE_CAT_ID)
    .map(task => ({
      id: task.id, title: task.text, category: task.category_name,
      planned: task.actual_only ? null : estimatedMinutes(task),
      plannedLabel: task.actual_only ? null : (task.start_time ?? task.time ?? null),
      plannedEnd: task.actual_only ? null : (task.end_time ?? null),
      actual: actualMinutes(task),
      skipped: task.actual_status === 'skipped',
    }))
    .filter(row => row.planned !== null || row.plannedLabel || row.actual !== null || row.skipped)
    .sort((a, b) => (a.plannedLabel ?? '99:99').localeCompare(b.plannedLabel ?? '99:99'))
  const comparable = timeline.filter(row => row.planned !== null && row.actual !== null)
  const totals = comparable.length ? comparable.reduce((sum, row) => ({
    planned: sum.planned + (row.planned ?? 0), actual: sum.actual + (row.actual ?? 0),
  }), { planned: 0, actual: 0 }) : null
  return {
    sleep: typeof sleep === 'number' && Number.isFinite(sleep) && sleep >= 0 && sleep <= 1440 ? sleep : null,
    condition: typeof condition === 'number' && Number.isInteger(condition) && condition >= 1 && condition <= 5 ? condition : null,
    timeline, totals, comparable: comparable.length,
  }
}
