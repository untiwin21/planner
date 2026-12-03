const test = require('node:test')
const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')
const { summarizeHours, taskOptions, validateHours } = require('../src/lib/visionHours.cjs')

function goal(extra) {
  return { id: randomUUID(), title: 'Long-term goal', categoryIds: [], taskIds: [],
    targetHours: 10000, archived: false, ...extra }
}

test('only explicitly linked actual minutes count, including prior and discarded work', () => {
  const study = goal({ categoryIds: ['study'] })
  const design = goal({ taskIds: ['sub'] })
  const a = { id: 's1', started_at: '2026-12-03T01:00:00Z', ended_at: '2026-12-03T02:00:00Z', duration_min: 60 }
  const b = { id: 's2', started_at: '2026-12-03T02:00:00Z', ended_at: '2026-12-03T02:30:00Z',
    duration_min: 30, subtask_id: 'sub' }
  const days = [
    { date: '2026-11-12', tasks: [{ id: 'old', category_id: 'study', discarded: true, actual_duration_min: 90 }] },
    { date: '2026-12-03', tasks: [
      { id: 'task', category_id: 'study', actual_duration_min: 90, actual_sessions: [a, b],
        subtasks: [{ id: 'sub', actual_duration_min: 30 }] },
      { id: 'copy', category_id: 'study', actual_sessions: [a] },
      { id: 'plan', category_id: 'study', duration_min: 600, done: true },
      { id: 'skipped', category_id: 'study', actual_status: 'skipped', actual_duration_min: 600 },
      { id: 'other', category_id: 'work', actual_duration_min: 400 },
    ] },
  ]
  assert.deepEqual(summarizeHours([study, design], days, Date.parse('2026-12-03T12:00:00Z')), [
    { id: study.id, minutes: 150, monthMinutes: 60, lastDate: '2026-12-03' },
    { id: design.id, minutes: 30, monthMinutes: 30, lastDate: '2026-12-03' },
  ])
})

test('documents start empty and a category or explicit task cannot claim two goals', () => {
  assert.deepEqual(validateHours({ version: 1, goals: [] }), { version: 1, goals: [] })
  assert.throws(() => validateHours({ version: 1, goals: [goal({ categoryIds: ['study'] }), goal({ categoryIds: ['study'] })] }))
  assert.throws(() => validateHours({ version: 1, goals: [goal({ taskIds: ['id'] }), goal({ taskIds: ['id'] })] }))
  assert.deepEqual(taskOptions([{ date: '2026-12-03', tasks: [
    { id: 'task', text: 'Parent', category_id: 'study', subtasks: [{ id: 'sub', text: 'Child' }] },
    { id: 'schedule', text: 'Appointment', category_id: 'schedule' },
  ] }]).map((row) => row.title), ['Parent', 'Parent / Child'])
})
