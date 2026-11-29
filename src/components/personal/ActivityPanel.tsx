'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useUserId } from '@/context/UserContext'
import { useDeviceRecords } from './useDeviceRecords'
import { ACTIVITY_KEY, EMPTY_ACTIVITY, activityBreakdown, dayActivity, mergeActivities, parseActivities, timelineActivity } from './activity'

const clock = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const dateInKorea = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date())
const timeRange = (start: number, end: number, date: string) => {
  const nextDay = Date.parse(date + 'T00:00:00+09:00') + 86_400_000
  return `${clock.format(start)}–${end === nextDay ? '24:00' : clock.format(end)}`
}

export function ActivityTimeline({ date }: { date: string }) {
  const userId = useUserId()
  const { records, ready, error } = useDeviceRecords(`${ACTIVITY_KEY}:${userId}`, EMPTY_ACTIVITY)
  const { spans, observed, active } = dayActivity(records, date)
  if (error) return <p className="border-b border-[var(--border)] px-4 py-2 text-xs">{error}</p>
  if (!ready) return null
  const combined = timelineActivity(spans)

  return (
    <details className="border-b border-[var(--border)] px-4 py-2">
      <summary className="cursor-pointer text-sm">기기 활동 · {spans.length ? `활동 ${Math.floor(active / 60_000)}분 / 관측 ${Math.floor(observed / 60_000)}분` : '미측정'}</summary>
      {spans.length > 0 ? <>
        <p className="mt-2 text-xs text-[var(--text-3)]">겹친 기기의 시간은 한 번만 합산합니다. 기록이 없는 구간은 미측정입니다.</p>
        <ol className="mt-2 max-h-40 space-y-1 overflow-y-auto text-sm">{combined.map(row =>
          <li key={row.start} className="flex gap-2">
            <time className="shrink-0 tabular-nums">{timeRange(row.start, row.end, date)}</time><span className="break-all">{row.labels.join(' · ')}</span>
          </li>)}</ol>
      </> : <p className="mt-2 text-xs text-[var(--text-3)]">개인 도구에서 이 기기의 활동 요약을 가져올 수 있습니다.</p>}
    </details>
  )
}

export function ActivityPanel() {
  const userId = useUserId()
  const { records, ready, error, change } = useDeviceRecords(`${ACTIVITY_KEY}:${userId}`, EMPTY_ACTIVITY)
  const [date, setDate] = useState(dateInKorea)
  const [showTotals, setShowTotals] = useState(false)
  const breakdown = useMemo(() => showTotals && date ? activityBreakdown(records, date) : null,
    [showTotals, date, records])
  const [notice, setNotice] = useState('')
  const timeout = useRef<number | undefined>(undefined)
  useEffect(() => {
    const listener = (event: Event) => {
      window.clearTimeout(timeout.current)
      setNotice('Chrome 기기 활동 ' + (event as CustomEvent<number>).detail + '개 구간을 동기화했습니다.')
    }
    window.addEventListener('planr:activity:saved', listener)
    return () => { window.removeEventListener('planr:activity:saved', listener); window.clearTimeout(timeout.current) }
  }, [])
  async function importFile(file?: File) {
    if (!file) return
    try {
      if (file.size > 5_000_000) throw new Error('최대 5 MB의 활동 요약을 가져올 수 있습니다.')
      const incoming = parseActivities(JSON.parse(await file.text()))
      if (change(current => mergeActivities(current, incoming))) setNotice(`${incoming.length}개 구간을 확인했습니다.`)
    } catch (cause) {
      setNotice(cause instanceof SyntaxError ? '활동 파일이 JSON 형식인지 확인해 주세요.' : (cause as Error).message)
    }
  }
  return (
    <section className="rounded-[18px] border border-[var(--border)] bg-white p-5 sm:p-6">
      <h2 className="text-xl font-bold">기기 활동</h2>
      <p className="mt-1 text-sm text-[var(--text-3)]">이 기기에 활동 요약을 가져오면 날짜별 타임라인에서 확인할 수 있습니다.</p>
      <div className="my-3 flex flex-wrap items-center gap-3 text-sm">
        <label className="cursor-pointer rounded-lg border border-[var(--border)] px-3 py-2 font-semibold focus-within:outline">
          요약 가져오기<input className="sr-only" type="file" accept=".json,application/json" disabled={!ready}
            onChange={event => { void importFile(event.target.files?.[0]); event.target.value = '' }} />
        </label>
        <button className="rounded-lg border border-[var(--border)] px-3 py-2 font-semibold" disabled={!records.length}
          onClick={() => { if (window.confirm('이 브라우저의 활동 요약을 지울까요?') && change(() => [])) setNotice('활동 요약을 지웠습니다.') }}>요약 지우기</button>
        <button className="rounded-lg border border-[var(--border)] px-3 py-2 font-semibold" disabled={!ready}
          onClick={() => {
            window.clearTimeout(timeout.current)
            setNotice('Chrome 확장 프로그램에 동기화를 요청했습니다.')
            timeout.current = window.setTimeout(() => setNotice('동기화를 확인하지 못했습니다. Chrome 확장 프로그램과 동기화 설정을 확인해 주세요.'), 8000)
            window.dispatchEvent(new Event('planr:activity:manual'))
          }}>Chrome 동기화</button>
        <span>{records.length}개 구간</span>
      </div>
      <p role="status" className="text-sm">{error || notice}</p>
      <details className="mb-4" onToggle={event => setShowTotals(event.currentTarget.open)}>
        <summary className="cursor-pointer font-medium">날짜별 사용시간</summary>
        <label className="mt-2 block text-sm">조회 날짜 <input type="date" value={date}
          onChange={event => setDate(event.target.value)} className="rounded border px-2 py-1" /></label>
        {breakdown && <div className="mt-2 grid gap-2 text-sm">
          <p>미측정 {breakdown.unmeasuredMinutes}분 · 동시 사용한 다른 앱은 각각 집계해요.</p>
          <p>사이트 {breakdown.sites.map(row => row.label + ' ' + row.minutes + '분').join(' · ') || '기록 없음'}</p>
          <p>프로그램 {breakdown.programs.map(row => row.label + ' ' + row.minutes + '분').join(' · ') || '기록 없음'}</p>
          <details>
            <summary>시간대별 활동</summary>
            <ul className="mt-2 grid gap-1 tabular-nums">
              {breakdown.hours.map((hour, index) =>
                Object.values(hour).some(Boolean) && <li key={index}>{String(index).padStart(2, '0')}시 · 브라우저 {hour.browser}분 · 프로그램 {hour.program}분 · 동시 {hour.parallel}분 · 자리 비움 {hour.idle}분</li>)}
            </ul>
          </details>
        </div>}
      </details>
      <ActivityTimeline date={date || dateInKorea()} />
    </section>
  )
}
