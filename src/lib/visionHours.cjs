'use strict'

const { actual } = require('./visionAssessment.cjs')
const uuid = (value) => typeof value === 'string' && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/.test(value)
const key = (value) => typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,99}$/.test(value)
const day = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value

function validateHours(document) {
  if (document?.version !== 1 || !Array.isArray(document.goals) || document.goals.length > 12) {
    throw new Error('Invalid goal document')
  }
  const ids = new Set()
  const categories = new Set()
  const tasks = new Set()
  function reserve(items, seen, max) {
    if (!Array.isArray(items) || items.length > max) throw new Error('Invalid Planner links')
    for (const item of items) {
      if (!key(item) || seen.has(item)) throw new Error('A Planner item can belong to only one goal')
      seen.add(item)
    }
    return items
  }
  const goals = document.goals.map((goal) => {
    if (!uuid(goal?.id) || ids.has(goal.id) || typeof goal.title !== 'string' ||
        !goal.title.trim() || goal.title.length > 100 ||
        !Number.isInteger(goal.targetHours) || goal.targetHours < 1 || goal.targetHours > 100000 ||
        typeof goal.archived !== 'boolean') {
      throw new Error('Invalid long-term goal')
    }
    ids.add(goal.id)
    return {
      id: goal.id, title: goal.title.trim(), targetHours: goal.targetHours, archived: goal.archived,
      categoryIds: reserve(goal.categoryIds, categories, 40),
      taskIds: reserve(goal.taskIds, tasks, 400),
    }
  })
  return { version: 1, goals }
}

function isTask(task) {
  return key(task.id) && !task.deleted_at && !['schedule', 'deadline'].includes(task.category_id)
}

function recordedMinutes(task, date, now) {
  if (task.actual_status === 'skipped') return null
  // The shared reader falls back to children. The ledger handles their attribution itself.
  return actual({ ...task, subtasks: [] }, date, now).minutes
}

function summarizeHours(goals, days, now) {
  const byTask = new Map()
  const byCategory = new Map()
  const totals = new Map()
  const seenSessions = new Set()
  const seenLegacy = new Set()
  for (const goal of goals) {
    totals.set(goal.id, { id: goal.id, minutes: 0, monthMinutes: 0, lastDate: null })
    goal.taskIds.forEach((id) => byTask.set(id, goal.id))
    goal.categoryIds.forEach((id) => byCategory.set(id, goal.id))
  }
  const currentMonth = new Date(now + 9 * 3600000).toISOString().slice(0, 7)
  function credit(goalId, minutes, date) {
    if (!goalId || !Number.isFinite(minutes) || minutes <= 0) return
    const total = totals.get(goalId)
    total.minutes += minutes
    if (date.startsWith(currentMonth)) total.monthMinutes += minutes
    if (!total.lastDate || total.lastDate < date) total.lastDate = date
  }
  for (const entry of days) {
    const date = entry.date
    const tasks = (entry.tasks ?? []).filter(isTask)
    const nested = new Set(tasks.flatMap((task) => (task.subtasks ?? []).map((child) => child.id)))
    for (const task of tasks) {
      if (nested.has(task.id) || task.actual_status === 'skipped') continue
      const goalId = byTask.get(task.id) ?? byCategory.get(task.category_id)
      const sessions = task.actual_sessions ?? []
      const addressed = new Set()
      for (const session of sessions) {
        if (session.subtask_id) addressed.add(session.subtask_id)
        const identity = session.id || [task.id, session.started_at, session.ended_at].join('|')
        if (seenSessions.has(identity)) continue
        const minutes = recordedMinutes({ actual_sessions: [session] }, date, now)
        if (minutes == null) continue
        seenSessions.add(identity)
        credit(byTask.get(session.subtask_id) ?? goalId, minutes, date)
      }
      if (!sessions.length) {
        const minutes = recordedMinutes(task, date, now)
        if (minutes != null) {
          const identity = date + '|' + task.id
          if (!seenLegacy.has(identity)) {
            seenLegacy.add(identity)
            credit(goalId, minutes, date)
          }
          continue
        }
      }
      for (const child of task.subtasks ?? []) {
        const identity = date + '|' + child.id
        if (addressed.has(child.id) || child.deleted_at || seenLegacy.has(identity)) continue
        const minutes = recordedMinutes(child, date, now)
        if (minutes == null) continue
        seenLegacy.add(identity)
        credit(byTask.get(child.id) ?? goalId, minutes, date)
      }
    }
  }
  return [...totals.values()]
}

function taskOptions(days) {
  return days.flatMap(({ date, tasks }) => (tasks ?? []).filter(isTask).flatMap((task) => {
    const entry = (item, title) => ({ id: item.id, title: title.slice(0, 240), date, categoryId: task.category_id })
    return [entry(task, String(task.text ?? '할 일')), ...(task.subtasks ?? [])
      .filter((child) => key(child.id) && !child.deleted_at)
      .map((child) => entry(child, String(task.text ?? '') + ' / ' + String(child.text ?? '하위 할 일')))]
  })).slice(0, 400)
}

module.exports = { validateHours, summarizeHours, taskOptions, day }
