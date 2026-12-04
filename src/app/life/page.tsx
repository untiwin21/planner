'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import { formatSleepMin } from '@/lib/dates'
import { useUserId } from '@/context/UserContext'
import { usePlanrStore } from '@/hooks/usePlanrStore'
import { koreaToday } from '@/lib/scheduleConflicts'
import { lifeSummary } from '@/lib/lifeSummary'

export default function LifePage() {
  const userId = useUserId()
  const { days, goals, syncReady } = usePlanrStore(userId)
  const today = koreaToday()
  const [date, setDate] = useState(today)
  const entry = useMemo(() => days.find(day => day.date === date), [days, date])
  const report = useMemo(() => lifeSummary(entry, goals), [entry, goals])
  const duration = (minutes: number | null) => minutes === null ? '미기록' : formatSleepMin(Math.round(minutes))
  const delta = report.totals ? Math.round(report.totals.actual - report.totals.planned) : null
  return (
    <main className="mx-auto min-h-screen max-w-5xl space-y-5 px-4 py-6 sm:px-6 md:py-8">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href="/" className="text-sm font-semibold text-[var(--purple)]">← 플래너</Link>
          <h1 className="mt-2 text-2xl font-bold">LIFE · 생활 기록</h1>
          <p className="mt-1 text-sm text-[var(--text-3)]">플래너에 이미 남긴 수면시간, 컨디션, 타임라인만 봐요. 새로 기록할 필요는 없어요.</p>
        </div>
        <label className="flex flex-wrap items-center gap-2 text-sm text-[var(--text-2)]">날짜
          <input type="date" max={today} value={date} onChange={event => {
            if (/^\d{4}-\d{2}-\d{2}$/.test(event.target.value) && event.target.value <= today) setDate(event.target.value)
          }} className="rounded-lg border border-[var(--border)] bg-white px-3 py-2" />
        </label>
      </header>
      {!syncReady && <p role="status" className="text-sm text-[var(--text-3)]">플래너 기록을 불러오는 중이에요.</p>}
      {syncReady && <>
        <section aria-label="수면·컨디션·일정 요약" className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-2xl border border-[var(--border)] bg-white p-4">
            <h2 className="text-sm font-semibold text-[var(--text-2)]">수면시간</h2>
            <p className="mt-2 text-xl font-bold">{duration(report.sleep)}</p>
          </div>
          <div className="rounded-2xl border border-[var(--border)] bg-white p-4">
            <h2 className="text-sm font-semibold text-[var(--text-2)]">컨디션</h2>
            <p className="mt-2 text-xl font-bold">{report.condition === null ? '미기록' : report.condition + ' / 5'}</p>
          </div>
          <div className="rounded-2xl border border-[var(--border)] bg-white p-4">
            <h2 className="text-sm font-semibold text-[var(--text-2)]">계획 대비 실제</h2>
            {report.totals ? <>
              <p className="mt-2 text-lg font-bold">계획 {duration(report.totals.planned)} / 실제 {duration(report.totals.actual)}</p>
              <p className="mt-1 text-sm text-[var(--text-3)]">{report.comparable}개 비교 · 차이 {delta === null ? '—' : (delta > 0 ? '+' : '') + delta + '분'}</p>
            </> : <p className="mt-2 text-xl font-bold">비교할 기록 없음</p>}
          </div>
        </section>
        <section aria-labelledby="life-timeline" className="rounded-2xl border border-[var(--border)] bg-white p-4 sm:p-5">
          <h2 id="life-timeline" className="text-base font-bold">플래너 타임라인</h2>
          <p className="mt-1 text-sm text-[var(--text-3)]">합계는 계획 시간과 실제 시간 모두 있는 같은 항목만 비교해요. 미기록은 0분이나 미실행을 뜻하지 않아요.</p>
          {!report.timeline.length ? <p className="mt-5 text-sm text-[var(--text-2)]">이 날짜에 표시할 타임라인 기록이 없어요.</p> :
            <ul className="mt-3 divide-y divide-[var(--border)]">
              {report.timeline.map(row => <li key={row.id} className="grid gap-1 py-3 sm:grid-cols-[minmax(0,1fr)_auto]">
                <div className="min-w-0 break-words"><p className="text-sm font-semibold">{row.title}</p>
                  <p className="text-xs text-[var(--text-3)]">{row.category}{row.plannedLabel ? ' · 계획 ' + row.plannedLabel + (row.plannedEnd ? '–' + row.plannedEnd : '') : ''}</p></div>
                <div className="flex flex-wrap gap-x-3 text-sm text-[var(--text-2)]"><span>계획 {duration(row.planned)}</span><span>실제 {row.skipped ? '건너뜀 기록' : duration(row.actual)}</span></div>
              </li>)}
            </ul>}
        </section>
      </>}
    </main>
  )
}
