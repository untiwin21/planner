const assert = require('node:assert/strict')
const fs = require('node:fs')
const ts = require('typescript')
const path = require('node:path')
const cache = {}
let rows = [], legacy = [], routines = [], goals = [], failure = null, race = null, queryLog = [], syncCalls = 0
const clone = value => JSON.parse(JSON.stringify(value))
const db = { auth: { getSession: async () => ({data:{session:{access_token:'test-session'}}}), getUser: async () => ({ data: { user: { id: 'owner' } } }) }, from(table) {
  let mode = 'read', payload, filters = [], selection, offset = 0, end = Infinity
  const q = {
    select(value) { selection = value; return q }, eq(k, v) { filters.push(row => ['meta','categories','config'].includes(k) ? JSON.stringify(row[k]) === v : row[k] === v); return q }, is(k, v) { return q.eq(k,v) },
    gte(k,v) { filters.push(row => row[k] >= v); return q }, lte(k,v) { filters.push(row => row[k] <= v); return q },
    in(k,v) { filters.push(row => v.includes(row[k])); return q }, order() { return q }, range(a,b) { offset=a; end=b; return q },
    contains(k,v) { filters.push(row => row[k]?._tasks?.some(t => t.id === v._tasks[0].id)); return q },
    delete() { mode = 'delete'; return q },
    insert(value) { mode = 'insert'; payload = value; return q }, update(value) { mode = 'update'; payload = value; return q },
    maybeSingle() { return q.then(result => ({ ...result, data: result.data?.[0] ?? null })) },
    then(resolve, reject) {
      return Promise.resolve().then(() => {
        queryLog.push({table, mode, selection})
        if (failure) return { data: null, error: { message: failure } }
        let data = table === 'tasks' ? legacy : table === 'routines' ? routines : table === 'short_goals' ? goals : table === 'day_entries' ? rows : []
        const match = row => filters.every(test => test(row))
        if (mode === 'insert') {
          if (table === 'short_goals') { goals.push(clone(payload)); return {data:[],error:null} }
          if (table === 'routines') {
            if (routines.some(row => row.id === payload.id)) return { data: null, error: { code: '23505' } }
            routines.push(clone(payload)); return { data: [], error: null }
          }
          if (rows.some(row => row.user_id === payload.user_id && row.date === payload.date)) return { data: null, error: { code: '23505' } }
          rows.push(clone(payload)); return { data: [], error: null }
        }
        if (['update', 'delete'].includes(mode) && race) { const action = race; race = null; action() }
        const found = data.filter(match)
        if (mode === 'delete' && table === 'routines') routines = routines.filter(row => !found.includes(row))
        if (mode === 'update') found.forEach(row => Object.assign(row, clone(payload)))
        const projected = selection?.includes('records:meta->_tasks') ? found.map(({id,date,meta})=>({id,date,records:meta._tasks??null})) : found
        return { data: clone(projected.slice(offset, end + 1)), error: null }
      }).then(resolve, reject)
    }
  }
  return q
} }
global.fetch = async (url, options) => {
  syncCalls++
  assert.equal(url, '/api/sync/day')
  const body = JSON.parse(options.body)
  if (race) { const action = race; race = null; action() }
  if (failure) return {ok:false,status:500}
  const row = rows.find(r => r.id === body.id && r.user_id === 'owner')
  const saved = !!row && JSON.stringify(row.meta) === JSON.stringify(body.expected)
  if (saved) { row.meta = clone(body.next); row.note = body.note }
  return {ok:true,json:async()=>({saved})}
}
global.window = { dispatchEvent() {} }
const snapshot = async () => ({ days: rows.map(row => { const { _tasks = [], ...meta } = row.meta; return { ...row, meta, tasks: _tasks.filter(t => !t.deleted_at), task_tombstones: _tasks.filter(t => t.deleted_at), categories: [] } }), goals: clone(goals), routines: [], logs: [], longGoals: [], weeklyReviews: {} })
function load(file, realSync = false) {
  const key = file + realSync
  if (cache[key]) return cache[key]
  const module = { exports: {} }
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  const req = name => {
    if (name === './supabase') return { supabase: db }
    const target = name.startsWith('@/') ? path.resolve('src', name.slice(2) + '.ts') : path.resolve(path.dirname(file), name + '.ts')
    return load(target, realSync)
  }
  new Function('require', 'module', 'exports', code)(req, module, module.exports)
  cache[key] = module.exports
  return module.exports
}
const { runAssistantTool: run, createAssistantRunner } = load(path.resolve('src/lib/plannerAssistant.ts'))
const { findScheduleConflicts: conflicts, validDate } = load(path.resolve('src/lib/scheduleConflicts.ts'))
const { upsertDayEntry } = load(path.resolve('src/lib/syncService.ts'), true)
;(async () => {
  {
  const mail = {
    date: '2026-09-30', kind: 'schedule', text: '면접',
    start_time: '08:30', end_time: '09:30',
    schedule_details: { source_url: 'https://mail.google.com/mail/u/0/#all/message1' },
    intake: { kind: 'mail', account_key: 'career-mailbox', record_key: 'message1', item_key: 'interview' },
  }
  const first = await run('planner_save_task', mail)
  assert.equal(first.saved, true)
  assert.match(first.task.id, /^intake-[a-f0-9]{64}$/)
  assert.equal(first.task.schedule_details.intake_origin, 'mail')
  assert.equal(first.task.schedule_details.visibility, 'public')
  assert.ok(!JSON.stringify(first).includes('career-mailbox'), 'internal mailbox key is not stored or returned')
  assert.equal((await run('planner_save_task', mail)).existing, true)
  assert.equal(rows[0].meta._tasks[0].history.length, 1, 'retry does not add history')
  const edited = await run('planner_save_task', { date: mail.date, task_id: first.task.id, text: '내가 고친 제목', expected_updated_at: first.task.updated_at })
  assert.equal((await run('planner_save_task', mail)).task.text, '내가 고친 제목', 'replay leaves user edit intact')
  assert.equal((await run('planner_save_task', { ...mail, date: '2026-10-01' })).reason, 'changed')
  assert.equal((await run('planner_save_task', { ...mail, start_time: '09:00' })).review_required, true)
  await assert.rejects(run('planner_save_task', { ...mail, allow_conflict: true }), /새 일정/)
  await assert.rejects(run('planner_save_task', { ...mail, schedule_details: { source_url: 'https://mail.google.com.example.net/mail/?x=1' } }), /HTTPS/)
  await assert.rejects(run('planner_save_task', { ...mail, end_time: '08:30' }), /시각/)
  await run('planner_delete_task', { date: mail.date, task_id: first.task.id, expected_updated_at: edited.task.updated_at })
  assert.equal((await run('planner_save_task', mail)).reason, 'deleted', 'retry never resurrects a deleted import')
  const deadline = { date: mail.date, kind: 'deadline', text: '서류 제출', schedule_details: { due_time: '14:00' },
    intake: { kind: 'user', record_key: 'user-message1', item_key: 'submit' } }
  const user = await run('planner_save_task', deadline)
  assert.equal(user.task.schedule_details.intake_origin, 'user')
  assert.equal(user.task.schedule_details.visibility, 'private')
  assert.equal(user.task.schedule_details.due_time, '14:00')
  assert.equal(user.task.start_time, undefined)
  const otherAccount = await run('planner_save_task', { ...mail, intake: { ...mail.intake, account_key: 'school-mailbox' } })
  assert.notEqual(otherAccount.task.id, first.task.id)
  const sameDay = { ...deadline, text: '동시 등록', intake: { ...deadline.intake, item_key: 'another' } }
  const parallel = await Promise.all([run('planner_save_task', sameDay), createAssistantRunner(db, 'owner')('planner_save_task', sameDay)])
  assert.equal(parallel.filter(x => x.existing).length, 1, 'concurrent same-day retry cannot duplicate a record')
  rows = []; queryLog = []; syncCalls = 0
  }
  const morning = { routine_id: 'morning', name: '모닝루틴', start_time: '06:30', duration_min: 30, period: 'morning', description: '양치 → 머리 감기 → 외출복 환복 → 거실 스트레칭 & 명상' }
  await assert.rejects(run('planner_add_routine', { ...morning, duration_min: -1 }), /소요시간/)
  await assert.rejects(run('planner_add_routine', { ...morning, days_of_week: [7] }), /요일/)
  assert.equal(routines.length, 0)
  const savedRoutine = await run('planner_add_routine', morning)
  assert.equal(savedRoutine.saved, true)
  assert.equal(routines[0].user_id, 'owner')
  assert.deepEqual(routines[0].config.days_of_week, [0, 1, 2, 3, 4, 5, 6])
  assert.equal(routines[0].config.duration_min, 30)
  await assert.rejects(run('planner_add_routine', morning), /이미 등록/)
  assert.equal(routines.length, 1, 'retry never duplicates or overwrites an existing routine')
  const checkInput = { routine_id: 'check', name: 'KPT 회고', kind: 'check', bundle: '나이트루틴', order: 1 }
  const check = await run('planner_add_routine', checkInput)
  assert.equal(check.saved, true)
  assert.equal(check.routine.time, null)
  assert.equal(check.routine.config.kind, 'check')
  assert.equal(check.routine.config.bundle, '나이트루틴')
  assert.equal(check.routine.config.duration_min, undefined)
  assert.equal(check.routine.order, 1)
  await assert.rejects(run('planner_add_routine', { ...checkInput, routine_id: 'invalid-check', start_time: '06:30' }), /시간/)
  await assert.rejects(run('planner_delete_routine', { routine_id: 'check', expected_updated_at: 0 }), /변경/)
  assert.equal(routines.length, 2)
  race = () => { routines.find(item => item.id === 'check').updated_at += 1 }
  await assert.rejects(run('planner_delete_routine', { routine_id: 'check', expected_updated_at: check.routine.updated_at }), /변경/)
  assert.equal(routines.length, 2, 'concurrent edits block deletion')
  const currentCheck = routines.find(item => item.id === 'check')
  assert.equal((await run('planner_delete_routine', { routine_id: 'check', expected_updated_at: currentCheck.updated_at })).saved, true)
  assert.equal(routines.length, 1)
  routines.push({ id: 'legacy', user_id: 'owner', name: 'old', status: 'active', updated_at: null, config: {}, time: null })
  assert.equal((await run('planner_delete_routine', { routine_id: 'legacy', expected_updated_at: 0 })).saved, true)
  assert.equal((await run('planner_delete_routine', { routine_id: 'legacy', expected_updated_at: 0 })).saved, true, 'delete retry is idempotent')
  assert.equal(routines.length, 1)
  assert.equal(validDate('2026-02-30'), false)
  assert.equal(validDate('2026-10-04'), true)
  await run('planner_save_task', { date: '2026-10-05', task_id: 'a', text: '면접 A', kind: 'schedule', start_time: '10:00', end_time: '11:00' })
  assert.equal(rows[0].meta._tasks.length, 1)
  await assert.rejects(run('planner_save_task', { date: '2026-10-05', task_id: 'b', text: '면접 B', kind: 'schedule', start_time: '10:30', end_time: '11:30' }), /일정 겹침/)
  assert.equal(rows[0].meta._tasks.length, 1, 'conflict must not save')
  await run('planner_save_task', { date: '2026-10-05', task_id: 'b', text: '면접 B', kind: 'schedule', start_time: '11:00', end_time: '12:00' })
  assert.equal(conflicts((await snapshot()).days).length, 0, 'touching boundaries are not overlaps')
  await assert.rejects(run('planner_save_task', { date: '2026-10-05', task_id: 'a', text: 'stale', expected_updated_at: 0 }), /변경된/)
  let a = rows[0].meta._tasks.find(t => t.id === 'a')
  await run('planner_delete_task', { date: '2026-10-05', task_id: 'a', expected_updated_at: a.updated_at })
  a = rows[0].meta._tasks.find(t => t.id === 'a')
  assert.ok(a.deleted_at)
  await run('planner_restore_task', { date: '2026-10-05', task_id: 'a', expected_updated_at: a.updated_at })
  assert.equal(rows[0].meta._tasks.find(t => t.id === 'a').deleted_at, undefined)
  await run('planner_save_feedback', { date: '2026-10-05', content: '실제 기록 기반 피드백', expected_updated_at: 0 })
  assert.equal(rows[0].meta.assistantReview.source, 'chatgpt')
  assert.equal(rows[0].meta._tasks.length, 2, 'feedback preserves tasks')
  await run('planner_save_task', { date: '2026-10-06', task_id: 'night', text: '야간 일정', kind: 'schedule', start_time: '23:00', end_time: '01:00' })
  await assert.rejects(run('planner_save_task', { date: '2026-10-07', task_id: 'next', text: '다음 날', kind: 'schedule', start_time: '00:30', end_time: '02:00' }), /일정 겹침/)
  await run('planner_save_task', { date: '2026-10-05', task_id: 'deadline', text: '지원 마감', kind: 'deadline', start_time: '10:30' })
  const result = await run('planner_read', { from: '2026-10-05', to: '2026-10-07' })
  assert.equal(result.timezone, 'Asia/Seoul')
  assert.equal(result.days.length, 2)
  race = () => { rows[0].meta.condition = 5; rows[0].meta.updated_at = Date.now() }
  await run('planner_save_task', { date: '2026-10-05', task_id: 'race', text: '추가 일정', kind: 'schedule', start_time: '15:00', end_time: '16:00' })
  assert.equal(rows[0].meta.condition, 5, 'CAS retry preserves a concurrent wellness edit')
  const current = clone(rows[0]), oldTask = { ...current.meta._tasks[0], text: 'older task', updated_at: 0 }
  await upsertDayEntry('owner', { ...current, meta: { sleep: 480, condition: 1, focus: 1, top3: [], updated_at: 0 }, tasks: [oldTask], categories: [] })
  assert.equal(rows[0].meta._tasks.length, 4, 'stale browser keeps assistant-created tasks')
  assert.equal(rows[0].meta._tasks[0].text, '면접 A', 'stale task cannot overwrite newer edit')
  assert.equal(rows[0].meta.assistantReview.content, '실제 기록 기반 피드백')
  const row = { id: 'legacy-day', user_id: 'owner', date: '2026-10-08', note: '', meta: { sleep: null, condition: null, focus: null, top3: [] } }
  rows.push(row); legacy = [{ id: 'legacy-task', day_id: row.id, user_id: 'owner', goal_id: null, text: '기존 일정', category_id: 'schedule', updated_at: 1 }]
  await run('planner_save_task', { date: row.date, task_id: 'new-task', text: '신규 일정', kind: 'schedule' })
  assert.equal(row.meta._tasks.length, 2, 'legacy tasks remain on migration')
  failure = 'network unavailable'
  await assert.rejects(run('planner_save_feedback', { date: '2026-10-05', content: '실패', expected_updated_at: rows[0].meta.assistantReview.updated_at }), /network unavailable/)
  failure = null
  const before = clone(rows.find(r => r.user_id === 'owner' && r.date === '2026-10-05'))
  const serverRun = createAssistantRunner(db, 'other-owner')
  delete global.window
  await serverRun('planner_save_task', { date: '2026-10-05', task_id: 'server-task', text: '서버 전용 항목', kind: 'schedule' })
  assert.deepEqual(rows.find(r => r.user_id === 'owner' && r.date === '2026-10-05'), before, 'injected account cannot change browser account')
  assert.equal(rows.find(r => r.user_id === 'other-owner').meta._tasks[0].id, 'server-task', 'server runner works without window')
  let rpcCalls = 0
  const rpcDb = { ...db, async rpc(name, args) {
    assert.equal(name, 'planner_compare_and_swap_day')
    assert.equal(typeof args.p_expected, 'object', 'snapshot travels as JSON body')
    rpcCalls++
    if (rpcCalls === 1) rows[0].meta.notes = ['concurrent note', 'x'.repeat(20000)]
    const row = rows.find(r => r.id === args.p_day_id && r.user_id === args.p_user_id)
    if (!row || JSON.stringify(row.meta) !== JSON.stringify(args.p_expected)) return { data: [], error: null }
    row.meta = clone(args.p_next)
    return { data: [{ id: row.id }], error: null }
  } }
  const bodyRun = createAssistantRunner(rpcDb, 'owner', undefined, true)
  await bodyRun('planner_save_task', { date: '2026-10-05', task_id: 'large-history', text: '본문 CAS', kind: 'deadline' })
  assert.equal(rpcCalls, 2, 'RPC CAS retries a concurrent edit')
  assert.equal(rows[0].meta.notes[0], 'concurrent note', 'large histories and concurrent notes are preserved')
  assert.ok(rows[0].meta._tasks.some(t => t.id === 'large-history'))
  const detailBase = { date: '2026-10-12', task_id: 'detail-test', text: '전형 상세', kind: 'schedule' }
  await assert.rejects(run('planner_save_task', { ...detailBase, schedule_details: {source_url:'javascript:alert(1)'} }), /원문 링크/)
  await assert.rejects(run('planner_save_task', { ...detailBase, schedule_details: {dependencies:[{id:'detail-test',requirement:'passed'}]} }), /자기 자신/)
  const detailed = await run('planner_save_task', { ...detailBase, schedule_details: {visibility:'public',description:'시험 안내',result:'unknown',next_steps:[{title:'면접 안내 확인',condition:'합격 후'}]} })
  assert.equal(detailed.saved, true)
  assert.equal(detailed.task.schedule_type, 'external')
  const updatedDetails = await run('planner_save_task', {date:detailBase.date,task_id:detailBase.task_id,expected_updated_at:detailed.task.updated_at,schedule_details:{result:'passed'}})
  assert.equal(updatedDetails.task.schedule_details.description,'시험 안내','partial monitoring updates preserve preparation details')
  assert.equal(updatedDetails.task.schedule_details.result,'passed')
  const verifiedDetails = await run('planner_read', {from:detailBase.date,to:detailBase.date})
  assert.deepEqual(verifiedDetails.days[0].tasks[0].schedule_details, updatedDetails.task.schedule_details, 'details survive actual saved record reload')
  const cutoff = await run('planner_save_task',{date:'2026-10-16',task_id:'cutoff-task',text:'HW 마감',kind:'deadline',start_time:'23:59'})
  assert.equal(cutoff.task.fixed,false)
  assert.equal(cutoff.task.start_time,undefined)
  assert.equal(cutoff.task.duration_min,undefined)
  assert.equal(cutoff.task.schedule_details.due_time,'23:59')
  const cutoffRead=await run('planner_read',{from:'2026-10-16',to:'2026-10-16'})
  assert.ok(cutoffRead.schedule_card_policy.deadline.includes('60분'))
  assert.equal(cutoffRead.days[0].tasks[0].schedule_details.due_time,'23:59')
  await assert.rejects(run('planner_save_task',{date:'2026-10-16',task_id:'bad-kind',text:'잘못된 마감',kind:'schedule',schedule_details:{kind:'deadline'}}),/일치/)
  const pendingCard = {card_id:'pending',title:'후속 면접',schedule_details:{timing:'undated',visibility:'public',result:'unknown'}}
  assert.equal((await run('planner_add_schedule_card',pendingCard)).saved,true)
  assert.equal((await run('planner_add_schedule_card',pendingCard)).existing,true)
  assert.equal(goals.length,1,'idempotent creation does not duplicate cards')
  assert.equal(goals[0].user_id,'owner')
  await assert.rejects(run('planner_add_schedule_card',{...pendingCard,date_from:'2026-10-08'}),/미정/)
  await assert.rejects(run('planner_set_card_result',{card_id:'pending',result:'failed',expected_categories:[]}),/변경된/)
  const expected = clone(goals[0].categories)
  assert.equal((await run('planner_set_card_result',{card_id:'pending',result:'failed',expected_categories:expected})).saved,true)
  const pendingRead = await run('planner_read',{from:'2026-01-01',to:'2026-01-02'})
  assert.equal(pendingRead.goals[0].id,'pending','undated cards remain readable outside internal anchor range')
  assert.equal(pendingRead.schedule_cards.find(c=>c.id==='pending').discardedBy,'pending')
  const beforePatch = clone(goals[0].categories)
  await assert.rejects(run('planner_update_card_details',{card_id:'pending',schedule_details:{timing:'exact'},expected_categories:[]}),/변경된/)
  assert.equal((await run('planner_update_card_details',{card_id:'pending',schedule_details:{timing:'exact',date_label:'10/22 12:00~13:15'},expected_categories:beforePatch})).saved,true)
  assert.equal(goals[0].categories.find(c=>c.id==='__schedule_details__').details.result,'failed','hidden outcome is preserved')
  assert.equal(goals[0].categories.find(c=>c.id==='__schedule_details__').details.timing,'exact')
  await assert.rejects(serverRun('planner_set_card_result',{card_id:'pending',result:'passed',expected_categories:goals[0].categories}),/찾을 수/)
  queryLog = []
  await run('planner_save_task',{date:'2026-10-16',task_id:'efficient-deadline',text:'기한',kind:'deadline'})
  assert.deepEqual([...new Set(queryLog.map(q=>q.table))],['day_entries'],'deadline saves never download unrelated tables')
  assert.equal(queryLog.filter(q=>q.selection?.includes('records:')).length,0,'non-occupying tasks need no conflict query')
  queryLog = []
  await run('planner_save_task',{date:'2026-10-16',task_id:'efficient-event',text:'행사',kind:'schedule',start_time:'09:00',end_time:'10:00'})
  assert.deepEqual([...new Set(queryLog.map(q=>q.table))],['day_entries'],'timed saves query only daily schedule records')
  assert.equal(queryLog.filter(q=>q.selection?.includes('records:')).length,1)
  const entry = (await snapshot()).days.find(day=>day.date==='2026-10-16')
  await upsertDayEntry('owner',entry)
  const priorCalls = syncCalls
  await upsertDayEntry('owner',(await snapshot()).days.find(day=>day.date===entry.date))
  assert.equal(syncCalls,priorCalls,'unchanged daily snapshots never invoke Vercel CAS')
  const historyState = (actual_min, actual_sessions, actual_start, actual_end) => ({ actual_min, actual_sessions, actual_start, actual_end })
  const first = historyState(33, 1, '14:55', '15:28'), second = historyState(48, 2, '14:00', '15:28')
  const lost = { id: 'lost', text: '준비', category_id: 'study', category_name: 'Study', done: false, discarded: true, updated_at: 10,
    history: [{ id: 'one', kind: 'actual_recorded', after: first }, { id: 'two', kind: 'actual_recorded', before: first, after: second }, { id: 'discard', kind: 'discarded', before: second, after: { discarded: true } }] }
  rows.push({ id: 'recovery', user_id: 'owner', date: '2026-10-24', note: 'keep', meta: { sleep: 480, _tasks: [lost] } })
  await assert.rejects(run('planner_recover_discarded_time', { date: '2026-10-24', task_id: 'lost', expected_updated_at: 9 }), /변경된/)
  const recovered = await run('planner_recover_discarded_time', { date: '2026-10-24', task_id: 'lost', expected_updated_at: 10 })
  assert.equal(recovered.saved, true)
  assert.equal(recovered.task.discarded, true, 'repair does not reopen the plan')
  assert.equal(recovered.task.actual_duration_min, 48)
  assert.deepEqual(recovered.task.actual_sessions.map(s => [s.started_at, s.ended_at, s.duration_min]), [
    ['2026-10-24T05:55:00.000Z', '2026-10-24T06:28:00.000Z', 33], ['2026-10-24T05:00:00.000Z', '2026-10-24T05:15:00.000Z', 15] ])
  assert.equal(rows.find(r => r.id === 'recovery').meta.sleep, 480)
  await assert.rejects(run('planner_recover_discarded_time', { date: '2026-10-24', task_id: 'lost', expected_updated_at: recovered.task.updated_at }), /덮어쓸/)
  const { recoverDiscardedTime } = load(path.resolve('src/lib/recoverDiscardedTime.ts'))
  assert.throws(() => recoverDiscardedTime({ ...lost, history: lost.history.slice(1) }, '2026-10-24'), /확정/)
  assert.throws(() => recoverDiscardedTime({ ...lost, deleted_at: 1 }, '2026-10-24'), /덮어쓸/)
  assert.throws(() => recoverDiscardedTime({ ...lost, history: [...lost.history, { kind: 'actual_recorded', after: {} }] }, '2026-10-24'), /안전/)
  const pinnedDate='2026-10-29'
  const storedTask={id:'drawer-study',text:'검증용 할 일',category_id:'study',category_name:'공부',category_color:'blue',done:false,duration_min:120,updated_at:1}
  rows.push({id:'drawer-test-day',user_id:'owner',date:pinnedDate,note:'keep',meta:{_tasks:[storedTask]}})
  await run('planner_save_task',{date:pinnedDate,task_id:'drawer-event',kind:'schedule',text:'검증용 일정',start_time:'11:00',end_time:'12:00'})
  const pin={date:pinnedDate,task_id:storedTask.id,expected_updated_at:1,pin_time:true,start_time:'10:00',end_time:'11:00'}
  await assert.rejects(run('planner_save_task',{...pin,end_time:'11:15'}),/겹침/)
  await assert.rejects(run('planner_save_task',{...pin,end_time:'09:00'}),/시각/)
  const pinned=await run('planner_save_task',pin)
  assert.equal(pinned.task.fixed,true)
  assert.equal(pinned.task.duration_min,60)
  assert.equal(pinned.task.category_id,'study')
  assert.equal(pinned.task.text,storedTask.text)
  assert.equal((await run('planner_read',{from:pinnedDate,to:pinnedDate})).days[0].tasks.find(t=>t.id===storedTask.id).start_time,'10:00')
  await assert.rejects(run('planner_save_task',pin),/변경된/)
  console.log('PASS: conflict rejection, boundaries, midnight, stale edits, delete/restore, feedback, CAS retry, cross-device merge, legacy preservation, failed-save reporting')
})().catch(error => { console.error(error); process.exitCode = 1 })
