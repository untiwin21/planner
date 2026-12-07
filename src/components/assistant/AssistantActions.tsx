'use client'
import { useState } from 'react'
import type { DayEntry, Task } from '@/types'
import { runAssistantTool } from '@/lib/plannerAssistant'
import { koreaToday, shiftDate, validDate, validTime } from '@/lib/scheduleConflicts'
import { active, drawerSlots, parseDrawerCommand, validateDrawerDraft, type DrawerDraft, type DrawerKind } from '@/lib/assistantDrawer'

type Snapshot = { days: DayEntry[]; categories: {id:string;name:string}[]; incomplete_times?: unknown[]; schedule_cards?: { id:string; title:string; from:string; to:string; discardedBy?:string; details:{timing?:string} }[] }
type Edit = { id:string; version:number }
const labels = { schedule:'일정', task:'할 일', deadline:'마감' }
const field = 'mt-1 block w-full rounded-lg border border-[var(--border)] bg-white p-2.5 text-base text-[var(--text)]'
const btn = 'rounded-lg border border-[var(--border)] px-3 py-2 text-sm font-medium hover:bg-[var(--surface-2)] disabled:opacity-40'
const primary = 'rounded-lg bg-[var(--purple)] px-3 py-2 text-sm font-semibold text-white disabled:opacity-40'
const read = async (from:string, to:string) => await runAssistantTool('planner_read',{from,to}) as Snapshot

export function AssistantActions({ ready }: { ready:boolean }) {
  const [command,setCommand] = useState('')
  const [date,setDate] = useState(koreaToday)
  const [snapshot,setSnapshot] = useState<Snapshot|null>(null)
  const [range,setRange] = useState<{from:string;to:string}|null>(null)
  const [draft,setDraft] = useState<DrawerDraft|null>(null)
  const [edit,setEdit] = useState<Edit|null>(null)
  const [categories,setCategories] = useState<{id:string;name:string}[]>([])
  const [category,setCategory] = useState('')
  const [visibility,setVisibility] = useState('private')
  const [proposal,setProposal] = useState<{draft:DrawerDraft; requestId:string; category:string; visibility:string; edit:Edit|null}|null>(null)
  const [duration,setDuration] = useState(60)
  const [slots,setSlots] = useState<{start:string;end:string}[]>([])
  const [busy,setBusy] = useState(false)
  const [notice,setNotice] = useState('')
  const [failed,setFailed] = useState(false)
  const [copied,setCopied] = useState(false)
  const [stored,setStored] = useState(false)

  async function action(work:()=>Promise<void>) {
    if (!ready || busy) return
    setBusy(true); setNotice(''); setFailed(false)
    try { await work() }
    catch(error) {
      setFailed(true)
      const message=error instanceof Error ? error.message : '실행하지 못했어요.'
      const conflict=/^일정 겹침으로 저장하지 않았습니다: (\[.*\])\./.exec(message)
      if(conflict) {
        try {
          const names=(JSON.parse(conflict[1]) as {second?:{text?:string}}[]).map(x=>x.second?.text).filter(Boolean)
          setNotice('겹치는 일정이 있어 저장하지 않았어요: '+[...new Set(names)].slice(0,3).join(', '))
        } catch { setNotice('겹치는 일정이 있어 저장하지 않았어요.') }
      } else setNotice(message)
    }
    finally { setBusy(false) }
  }
  function applyCategories(data:Snapshot) {
    const usable = data.categories.filter(c=>c?.id && c?.name && !['schedule','deadline'].includes(c.id))
    setCategories(usable)
    setCategory(old=>usable.some(c=>c.id===old)?old:usable[0]?.id??'')
  }
  function startDraft(value:DrawerDraft, item?:Task) {
    setDraft(value); setProposal(null); setSlots([]); setStored(false); setVisibility('private'); setNotice(''); setFailed(false)
    setEdit(item?{id:item.id,version:item.updated_at??0}:null)
  }
  async function show(from:string,to=from) {
    if (!validDate(from) || !validDate(to)) throw new Error('조회할 날짜를 선택해 주세요.')
    const value=await read(from,to)
    setSnapshot(value);setRange({from,to});applyCategories(value)
  }
  async function interpret() {
    const parsed=parseDrawerCommand(command,koreaToday())
    if ('range' in parsed) { setDate(parsed.range.from); await show(parsed.range.from,parsed.range.to); return }
    setDate(parsed.draft.date)
    startDraft(parsed.draft)
    if(parsed.draft.kind==='task') applyCategories(await read(parsed.draft.date,parsed.draft.date))
  }
  async function suggest() {
    if (!draft || !validDate(draft.date)) throw new Error('먼저 날짜를 선택해 주세요.')
    const data=await read(shiftDate(draft.date,-1),draft.date)
    const result=drawerSlots(data.days,draft.date,duration,edit?.id)
    setSlots(result.slots)
    setNotice((result.slots.length ? '등록된 시간 블록을 기준으로 계산했어요.' : '09:00~21:00 사이에 조건에 맞는 시간이 없어요.')+(result.incomplete?' 시간이 미정인 일정은 계산에 반영할 수 없어요.':''))
  }
  async function preview() {
    if (!draft) return
    validateDrawerDraft(draft)
    if(edit && (!draft.start || !draft.end)) throw new Error('재배치할 시작과 종료 시각을 모두 적어 주세요.')
    if(!edit && draft.kind==='task' && !category) throw new Error('할 일 카테고리를 선택해 주세요. 없다면 플래너에서 먼저 추가해 주세요.')
    const data=await read(shiftDate(draft.date,-1),draft.date)
    const duplicate=data.days.find(d=>d.date===draft.date)?.tasks.some(t=>active(t) && !edit
      && t.text.trim()===draft.title.trim() && (draft.kind==='task'? !['schedule','deadline'].includes(t.category_id):t.category_id===draft.kind)
      && (draft.kind==='deadline'?t.schedule_details?.due_time??'':t.start_time||t.time||'')===draft.start)
    if(duplicate) throw new Error('같은 날짜와 시작 시각에 같은 제목의 항목이 이미 있어요.')
    if(data.incomplete_times?.length && draft.kind!=='deadline' && draft.start)
      setNotice('시간 정보가 없는 일정도 있어요. 해당 일정과의 겹침은 확인할 수 없어요.')
    setProposal({draft:{...draft,title:draft.title.trim()},requestId:crypto.randomUUID(),category,visibility,edit})
  }
  async function save() {
    if (!proposal || stored) return
    const {draft:d,requestId,edit:e,visibility:v,category:c}=proposal
    const input:Record<string,unknown>={date:d.date,kind:d.kind,...(!e?{text:d.title}:{task_id:e.id,expected_updated_at:e.version})}
    if(d.kind==='task') {
      if(!e) Object.assign(input,{task_id:requestId,category_id:c})
      if(d.start) Object.assign(input,{start_time:d.start,end_time:d.end,pin_time:true})
    } else if(!e) {
      input.intake={kind:'user',record_key:requestId,item_key:'drawer'}
      input.schedule_details=d.kind==='deadline'?{kind:'deadline',...(d.start?{due_time:d.start}:{})}:{kind:'event',visibility:v}
      if(d.kind==='schedule' && d.start) input.start_time=d.start
      if(d.kind==='schedule' && d.end) input.end_time=d.end
    } else Object.assign(input,{start_time:d.start,end_time:d.end})
    const result=await runAssistantTool('planner_save_task',input) as {saved?:boolean;task?:Task;warning?:string}
    if(!result.saved || !result.task) throw new Error('저장이 확인되지 않았어요. 일정 목록을 다시 확인해 주세요.')
    setStored(true)
    const resultText=(e?'시간을 바꿨어요: ':'Planner에 저장했어요: ')+d.title
    try {
      await show(d.date)
      setNotice(resultText+(result.warning?' '+result.warning:''))
    } catch { setNotice(resultText+' 목록을 다시 불러오지 못했어요.') }
    setProposal(null);setDraft(null);setSlots([])
  }
  const patch=(next:Partial<DrawerDraft>)=>{setDraft(old=>old?{...old,...next}:null);setSlots([])}
  const visibleDays=snapshot?.days.filter(d=>d.date>=(range?.from??'')&&d.date<=(range?.to??'9999'))??[]
  const taskIds=new Set(visibleDays.flatMap(d=>d.tasks.map(t=>t.id)))
  const cards=snapshot?.schedule_cards?.filter(c=>!c.discardedBy && !taskIds.has(c.id) && c.details?.timing!=='undated').slice(0,20)??[]
  return <div className="space-y-5">
    <section>
      <label htmlFor="drawer-command" className="text-sm font-semibold">무엇을 할까요?</label>
      <form onSubmit={e=>{e.preventDefault();void action(interpret)}} className="mt-1 flex gap-2">
        <input id="drawer-command" value={command} maxLength={250} onChange={e=>{setCommand(e.target.value);setCopied(false)}} className={field+' !mt-0 min-w-0'} placeholder="예: 내일 14:00~15:00 회의 일정 추가" disabled={!ready||busy||!!proposal}/>
        <button className={primary+' shrink-0'} disabled={!ready||busy||!!proposal||!command.trim()}>확인</button>
      </form>
      <p className="mt-2 text-xs leading-relaxed text-[var(--text-2)]">‘오늘 일정 조회’, ‘이번 주 일정’, ‘내일 제어 복습 할 일 추가’처럼 입력하세요.</p>
    </section>
    <fieldset disabled={!ready||busy||!!proposal} className="space-y-4 disabled:opacity-60">
      <section className="flex flex-wrap items-end gap-2">
        <label className="min-w-0 flex-1 text-sm">날짜<input aria-label="비서 조회 날짜" type="date" value={date} onChange={e=>setDate(e.target.value)} className={field}/></label>
        <button type="button" className={btn} onClick={()=>void action(()=>show(date))}>일정 보기</button>
        <button type="button" className={btn} onClick={()=>startDraft({kind:'schedule',date,title:'',start:'',end:''})}>새 항목</button>
      </section>
      {!!snapshot && <section className="rounded-lg border border-[var(--border)] p-3">
        <h3 className="text-sm font-semibold">{range?.from}{range?.to!==range?.from?' ~ '+range?.to:''} · 일정과 할 일</h3>
        {!visibleDays.some(d=>d.tasks.some(active)) && !cards.length && <p className="mt-2 text-sm text-[var(--text-2)]">예정된 항목이 없어요.</p>}
        <ul className="mt-1 divide-y divide-[var(--border)]">
        {visibleDays.flatMap(day=>day.tasks.filter(active).map(t=>{
          const kind:DrawerKind=t.category_id==='schedule'?'schedule':t.category_id==='deadline'?'deadline':'task'
          const start=t.start_time||t.time||''
          return <li key={day.date+'-'+t.id} className="flex items-center justify-between gap-2 py-2 text-sm">
            <div className="min-w-0"><p className="break-words">{t.text}</p><p className="text-xs text-[var(--text-2)]">{day.date.slice(5)} · {labels[kind]} · {kind==='deadline'?t.schedule_details?.due_time||'시각 미정':start?start+(t.end_time?'–'+t.end_time:''):'미배치'}</p></div>
            {kind!=='deadline'&&<button aria-label={t.text+' 시간 배치'} type="button" className={btn+' shrink-0'} onClick={()=>startDraft({kind,date:day.date,title:t.text,start:validTime(start)?start:'',end:validTime(t.end_time)?t.end_time:''},t)}>{start?'시간 변경':'배치'}</button>}
          </li>
        }))}
        {cards.map(c=><li key={c.id} className="break-words py-2 text-sm">{c.title}<p className="text-xs text-[var(--text-2)]">{c.from}{c.to!==c.from?' ~ '+c.to:''} · {c.details.timing==='window'?'예정 기간':'일정 카드'}</p></li>)}
        </ul>
      </section>}
      {draft && <section className="space-y-3 rounded-lg border border-[var(--border)] p-3">
        <h3 className="font-semibold">{edit?'시간 배치 · '+draft.title:'새 항목'}</h3>
        {!edit && <>
          <label className="block text-sm">종류<select value={draft.kind} className={field} onChange={e=>{
            const kind=e.target.value as DrawerKind
            patch({kind,start:'',end:''})
            if(kind==='task') void action(async()=>applyCategories(await read(draft.date,draft.date)))
          }}><option value="schedule">일정</option><option value="task">할 일</option><option value="deadline">마감</option></select></label>
          <label className="block text-sm">제목<input maxLength={200} className={field} value={draft.title} onChange={e=>patch({title:e.target.value})}/></label>
          {draft.kind==='schedule' && <label className="block text-sm">일정 유형<select className={field} value={visibility} onChange={e=>setVisibility(e.target.value)}><option value="private">개인 일정</option><option value="public">공식 일정</option></select></label>}
          {draft.kind==='task' && <label className="block text-sm">카테고리<select className={field} value={category} onChange={e=>setCategory(e.target.value)}><option value="">선택</option>{categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
        </>}
        <div className="grid grid-cols-2 gap-2">
          <label className="col-span-2 text-sm">등록 날짜<input className={field} type="date" value={draft.date} disabled={!!edit} onChange={e=>patch({date:e.target.value})}/></label>
          <label className="min-w-0 text-sm">{draft.kind==='deadline'?'마감 시각':'시작 시각'}<input className={field} type="time" value={draft.start} onChange={e=>patch({start:e.target.value})}/></label>
          {draft.kind!=='deadline'&&<label className="min-w-0 text-sm">종료 시각<input className={field} type="time" value={draft.end} onChange={e=>patch({end:e.target.value})}/></label>}
        </div>
        {draft.kind==='task'&&<div className="flex flex-wrap items-center gap-2">
          <select aria-label="배치할 시간 길이" className="rounded-lg border border-[var(--border)] p-2 text-sm" value={duration} onChange={e=>{setDuration(Number(e.target.value));setSlots([])}}>{[15,30,45,60,90,120].map(m=><option key={m} value={m}>{m}분</option>)}</select>
          <button type="button" className={btn} onClick={()=>void action(suggest)}>빈 시간 추천</button>
          {slots.map(slot=><button key={slot.start} type="button" className={btn} onClick={()=>patch(slot)}>{slot.start}–{slot.end}</button>)}
        </div>}
        <button type="button" className={primary} onClick={()=>void action(preview)}>저장 내용 확인</button>{' '}
        <button type="button" className={btn} onClick={()=>{setDraft(null);setSlots([])}}>닫기</button>
      </section>}
    </fieldset>
    {proposal && <section aria-label="저장 미리보기" className="space-y-3 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-3 text-sm">
      <p className="font-semibold">{proposal.edit?'시간 변경':'새 '+labels[proposal.draft.kind]} · {proposal.draft.title}</p>
      <p>{proposal.draft.date} {proposal.draft.start||'시간 미지정'}{proposal.draft.end?'–'+proposal.draft.end:''}</p>
      <button type="button" className={primary} disabled={!ready||busy||stored} onClick={()=>void action(save)}>이대로 저장</button>{' '}
      <button type="button" className={btn} disabled={busy} onClick={()=>{setProposal(null);setNotice('')}}>수정하기</button>
    </section>}
    {notice && <p role={failed?'alert':'status'} className={'break-words rounded-lg p-3 text-sm '+(failed?'bg-red-50 text-red-900':'bg-[var(--surface-2)]')}>{notice}</p>}
    {busy && <p role="status" className="text-sm">Planner에서 확인 중…</p>}
    <details className="border-t border-[var(--border)] pt-3 text-sm">
      <summary className="cursor-pointer font-semibold">복잡한 요청은 ChatGPT에서</summary>
      <p className="mt-2 leading-relaxed text-[var(--text-2)]">여기서는 정해진 명령과 빈 시간 계산을 처리해요. 여러 날짜를 다시 짜거나 조건을 비교하려면 기존 일정 관리 ChatGPT 대화에서 요청하세요. 이 버튼들은 Planner 기록을 보내지 않아요.</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <a className={btn} href="https://chatgpt.com/" target="_blank" rel="noopener noreferrer">ChatGPT 열기 ↗</a>
        <button className={btn} type="button" disabled={!command.trim()} onClick={async()=>{try{await navigator.clipboard.writeText(command);setCopied(true)}catch{setFailed(true);setNotice('복사하지 못했어요. 입력칸에서 직접 복사해 주세요.')}}}>{copied?'요청 복사됨':'입력한 요청 복사'}</button>
      </div>
    </details>
  </div>
}
