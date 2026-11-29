'use client'

import { useEffect, useState } from 'react'

type Assessment = {
  mode: 'ollama' | 'template'
  goal: string
  audience: string
  feasibility: string
  alternatives: string
  criterion: string
  feedback: string
  risks: string[]
}
type Idea = {
  id: string
  title: string
  description: string
  status: 'queued' | 'ready' | 'failed' | 'waiting'
  assessment?: Assessment
  checks?: string[]
  error?: string
}
const api = '/api/personal/ideas'
const field = 'rounded-lg border border-[var(--border)] bg-white px-3 py-2'
const button = field + ' text-sm font-semibold'

export function IdeaLab() {
  const [available, setAvailable] = useState(false)
  const [ideas, setIdeas] = useState<Idea[]>([])
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)

  async function refresh() {
    const response = await fetch(api, { cache: 'no-store' })
    const data = await response.json()
    if (!response.ok) throw new Error(data.error)
    setAvailable(data.available)
    setIdeas(data.ideas ?? [])
  }

  useEffect(() => {
    if (!['localhost', '127.0.0.1'].includes(window.location.hostname)) return
    void refresh().catch(() => setError('로컬 작업 목록을 읽을 수 없습니다.'))
    const timer = window.setInterval(() => { if (!document.hidden) void refresh().catch(() => {}) }, 6000)
    return () => clearInterval(timer)
  }, [])

  return (
    <section className="rounded-[18px] border border-[var(--border)] bg-white p-5 sm:p-6">
      <h2 className="text-xl font-bold">Idea Lab</h2>
      {!available ? <p className="mt-2 text-sm text-[var(--text-3)]">이 기기에서 Idea Lab 워커와 Planner를 실행하면 아이디어를 등록할 수 있습니다.</p> :
        <>
          <form className="mt-3 grid gap-3" onSubmit={async event => {
            event.preventDefault()
            const form = event.currentTarget
            const values = new FormData(form)
            setError('')
            setPending(true)
            try {
              const file = values.get('notes')
              if (file instanceof File && file.size > 20_000) throw new Error('첨부는 최대 20 KB입니다.')
              const notes = file instanceof File ? await file.text() : ''
              const response = await fetch(api, { method: 'POST', headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ title: values.get('title'), description: values.get('description'), notes }) })
              if (!response.ok) throw new Error((await response.json()).error)
              form.reset()
              await refresh()
            } catch (cause) {
              setError((cause as Error).message || '작업을 등록하지 못했습니다.')
            } finally {
              setPending(false)
            }
          }}>
            <label className="grid gap-1 text-sm">제목<input name="title" className={field} maxLength={120} required /></label>
            <label className="grid gap-1 text-sm">아이디어<textarea name="description" className={field} maxLength={2000} required /></label>
            <label className="grid gap-1 text-sm">선택 첨부 (.txt, .md)<input type="file" name="notes" accept=".txt,.md,text/plain" className={field} /></label>
            <div className="flex gap-2">
              <button className={button} disabled={pending}>대기열에 넣기</button>
              <button type="button" className={button} onClick={() => { void refresh().catch(() => setError('로컬 작업 목록을 읽을 수 없습니다.')) }}>결과 새로고침</button>
            </div>
          </form>
          <ul className="mt-3 divide-y divide-[var(--border)]">
            {ideas.map(idea => <li key={idea.id} className="space-y-2 py-3 text-sm">
              <div className="flex items-center gap-3">
                <strong className="flex-1 break-all">{idea.title}</strong>
                <span>{idea.status === 'ready' ? '검토 가능' : idea.status === 'failed' ? '생성 실패' : idea.status === 'waiting' ? '모델 설정 필요' : '처리 대기'}</span>
                <button className={button} onClick={async () => {
                  if (!window.confirm('이 아이디어와 결과물을 지울까요?')) return
                  try {
                    if (!(await fetch(`${api}/${idea.id}`, { method: 'DELETE' })).ok) throw new Error()
                    await refresh()
                  } catch { setError('작업을 삭제하지 못했습니다.') }
                }}>삭제</button>
              </div>
              {idea.error && <p>{idea.error}</p>}
              {idea.assessment && <details>
                <summary className="cursor-pointer">{idea.assessment.mode === 'ollama' ? '로컬 모델 분석' : '기본 실험 양식'}</summary>
                <dl className="my-2 grid gap-1">
                  <dt className="font-semibold">목표와 사용자</dt><dd>{idea.assessment.goal} · {idea.assessment.audience}</dd>
                  <dt className="font-semibold">현실성 및 대안</dt><dd>{idea.assessment.feasibility} · {idea.assessment.alternatives}</dd>
                  <dt className="font-semibold">위험과 가정</dt><dd>{idea.assessment.risks.join(' · ')}</dd>
                  <dt className="font-semibold">검토 기준</dt><dd>{idea.assessment.criterion}</dd>
                  <dt className="font-semibold">피드백</dt><dd>{idea.assessment.feedback}</dd>
                </dl>
                {!!idea.checks?.length && <ul className="mb-2 list-disc pl-5">{idea.checks.map(check => <li key={check}>{check}</li>)}</ul>}
                {idea.status === 'ready' && <a className="font-semibold text-[var(--purple)] underline" href={`${api}/${idea.id}`} target="_blank" rel="noreferrer">로컬 프로토타입 열기</a>}
              </details>}
            </li>)}
          </ul>
        </>}
      <p role="status" className="text-sm">{error}</p>
    </section>
  )
}
