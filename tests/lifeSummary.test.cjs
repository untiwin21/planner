const assert = require('node:assert/strict')
const path = require('node:path')
const fs = require('node:fs')
const ts = require('typescript')
const root = path.resolve(__dirname, '../src')
const loaded = new Map()
function requireTS(file) {
  if (loaded.has(file)) return loaded.get(file).exports
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText
  const mod = { exports: {} }
  loaded.set(file, mod)
  new Function('require', 'exports', 'module', code)(name => name.startsWith('@/') ?
    requireTS(path.join(root, name.slice(2) + '.ts')) : name.startsWith('.') ?
      requireTS(path.resolve(path.dirname(file), name + '.ts')) : require(name), mod.exports, mod)
  return mod.exports
}
const { lifeSummary } = requireTS(path.join(root, 'lib/lifeSummary.ts'))
const row = (id, props) => ({ id, text: id, category_id: 'work', ...props })
const fixture = {
  date: '2026-12-04', meta: { sleep: 450, condition: 3, linkedGoalTaskIds: ['goal'] },
  tasks: [
    row('plan + actual', { start_time: '06:55', duration_min: 30, actual_duration_min: 900, actual_sessions: [{duration_min: 40}] }),
    row('actual only', { actual_only: true, start_time: '07:00', duration_min: 15, actual_duration_min: 20 }),
    row('unknown actual', { start_time: '08:00', duration_min: 45 }),
    row('skipped', { duration_min: 10, actual_status: 'skipped' }),
    row('deadline', { category_id: 'deadline', start_time: '09:00', actual_duration_min: 20 }),
    row('discarded', { discarded: true, duration_min: 100, actual_duration_min: 20 }),
    row('deleted', { deleted_at: 1, duration_min: 100, actual_duration_min: 20 }),
  ],
}
const goals = [{ date_from: fixture.date, date_to: fixture.date, tasks: [row('goal', { duration_min: 15, actual_duration_min: 20 })] }]
const result = lifeSummary(fixture, goals)
assert.equal(result.sleep, 450)
assert.equal(result.condition, 3)
assert.deepEqual(result.totals, { planned: 45, actual: 60 })
assert.equal(result.comparable, 2)
assert.deepEqual(result.timeline.map(({id}) => id), ['plan + actual', 'unknown actual', 'actual only', 'skipped', 'goal'])
assert.equal(result.timeline.find(x => x.id === 'unknown actual').actual, null)
assert.equal(result.timeline.find(x => x.id === 'actual only').planned, null)
assert.equal(lifeSummary(undefined).sleep, null)
assert.equal(lifeSummary({ meta:{sleep:0,condition:1}, tasks:[] }).sleep, 0)
assert.equal(lifeSummary({ meta:{sleep:1500,condition:6},tasks:[] }).condition, null)
assert.equal(lifeSummary({ meta:{},tasks:[row('missing',{duration_min:30})] }).totals, null)
console.log('PASS: Planner LIFE paired timeline, missing values, linked goals and sleep/condition')

const { deskLifeRange, summarizeDeskLife } = requireTS(path.join(root, 'lib/visionDeskSummary.ts'))
const range = deskLifeRange(Date.parse('2026-12-06T15:00:00Z'))
assert.deepEqual(range, {from:'2026-11-30',to:'2026-12-06'})
const second = {date:'2026-12-05', meta: {sleep: 0, condition: null, note: 'private note'}, tasks: []}
const summary = summarizeDeskLife(range, [fixture, second, {...second,date:'2026-12-07'}], goals)
assert.deepEqual(summary, { ...range,
  sleep:{meanMinutes:225,days:2}, condition:{mean:3,days:1},
  timeline:{paired:2,plannedMinutes:45,actualMinutes:60},
})
assert.deepEqual(summarizeDeskLife(range, [], []).timeline, {paired:0,plannedMinutes:null,actualMinutes:null})
assert.equal(JSON.stringify(summary).includes('private note'), false)
console.log('PASS: KST completed week, aggregate only, explicit zero vs missing')
