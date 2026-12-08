const assert = require('node:assert/strict')
const fs = require('node:fs'), path = require('node:path'), ts = require('typescript')
const memo = new Map()
function load(file) {
  if (memo.has(file)) return memo.get(file)
  const mod = {exports:{}}
  new Function('require','module','exports',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(
    name=>load(name.startsWith('@/')?path.resolve('src',name.slice(2)+'.ts'):path.resolve(path.dirname(file),name+'.ts')),mod,mod.exports)
  memo.set(file,mod.exports)
  return mod.exports
}
const { parseDrawerCommand: parse, drawerSlots } = load(path.resolve('src/lib/assistantDrawer.ts'))
const today='2026-12-07'
assert.deepEqual(parse('내일 오후 2시부터 3시까지 주간 회의 일정 추가',today).draft,
  {kind:'schedule',date:'2026-12-08',title:'주간 회의',start:'14:00',end:'15:00'})
assert.deepEqual(parse('모레 18:30 보고서 제출 마감 등록해줘',today).draft,
  {kind:'deadline',date:'2026-12-09',title:'보고서 제출',start:'18:30',end:''})
assert.deepEqual(parse('다음 주 일정 보여줘',today).range,{from:'2026-12-14',to:'2026-12-20'})
assert.equal(parse('내일 14:00~15:00 제어 복습 할 일 추가',today).draft.kind,'task')
assert.equal(parse('내일 제어 복습 할 일 추가',today).draft.start,'')
const half = {kind:'schedule',date:today,title:'표본 실습',start:'13:30',end:'14:45'}
for (const expr of ['오후 1시 반 ~ 2시 45분','오후 1시반부터 2시45분까지','13:30~14:45']) {
  assert.deepEqual(parse('오늘 '+expr+' 표본 실습 일정 추가해줘',today).draft,half)
}
assert.equal(parse('오늘 오전 12시 반 회의 일정 추가',today).draft.start,'00:30')
assert.equal(parse('오늘 오후 12시 반 회의 일정 추가',today).draft.start,'12:30')
assert.throws(()=>parse('오늘 1시 반 ~ 2시 45분 표본 실습 일정 추가해줘',today),/오전·오후/)
for (const expr of ['오후 1시 반 ~','오후 1시 반 ~ 2:4','오후 1시 반 ~ 2시 45','오후 1시 반 ~ 오후 13시','오후 1시 20분 반 ~ 2시','오후 1시 반 에서 2시','13:30~14:45 ~ 16:00']) {
  assert.throws(()=>parse('오늘 '+expr+' 표본 실습 일정 추가',today),/시간|시각/,expr)
}
assert.equal(parse('오늘 오후 1시 반 반도체 실습 일정 추가',today).draft.title,'반도체 실습')

for (const command of ['내일 3시 회의 일정 추가','내일 26:00 회의 일정 추가','2026-02-29 회의 일정 추가','내일 15:00~14:00 회의 일정 추가','내일 14:00 공부 할 일 추가','내일 시간 아무렇게나 일정 잡아줘']) assert.throws(()=>parse(command,today),command)
const times=(start_time,end_time,extra={})=>({id:start_time+'-'+end_time,category_id:'schedule',start_time,end_time,...extra})
const result=drawerSlots([{date:'2026-12-08',tasks:[times('09:30','11:00'),times('10:00','20:00',{category_id:'deadline'}),times('','')]}],
'2026-12-08',60,undefined,new Date('2026-12-07T01:00:00Z'))
assert.deepEqual(result.slots[0],{start:'11:00',end:'12:00'})
assert.equal(result.incomplete,true)
const rounded=drawerSlots([],'2026-12-08',30,undefined,new Date('2026-12-08T00:17:00Z'))
assert.deepEqual(rounded.slots[0],{start:'09:30',end:'10:00'})
console.log('PASS: 명령 해석, 서울 날짜, 잘못된 시간 거절, 고정 일정 피하기, 미정 표시')
