'use client'

import { useState } from 'react'
import type { Research } from '@/lib/taskResearch'
import { supabase } from '@/lib/supabase'

const statuses: Record<string, string> = {
  disabled: '일반 Task 웹 검색이 비활성화되어 있습니다.', idle: '웹에서 근거를 찾습니다.', loading: '공식 출처를 조사하는 중입니다.',
  pending: '조사 요청이 처리 중입니다. 잠시 후 다시 열면 확인할 수 있습니다.',
  limit: '오늘의 자동 조사 횟수를 사용했습니다.', needs_input: '민원명이나 알아볼 내용을 Task 제목에 적어 주세요.',
  unverified: '확인 가능한 출처를 찾지 못했습니다.', unavailable: '자동 조사 연결을 확인할 수 없습니다.',
}

export function ResearchPreview({ id, date }: { id: string; date: string }) {
  const [status, setStatus] = useState('idle')
  const [research, setResearch] = useState<Research>()
  async function open() {
    if (status === 'loading' || status === 'ready') return
    setStatus('loading')
    try {
      const { data } = await supabase!.auth.getSession()
      if (!data.session) throw new Error()
      const reply = await fetch('/api/personal/research', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + data.session.access_token },
        body: JSON.stringify({ id, date }),
      })
      const result = await reply.json()
      setResearch(result.research ?? undefined)
      setStatus(result.status)
    } catch {
      setStatus('unavailable')
    }
  }
  return (
    <details className="mr-2 flex-1 rounded-lg border border-[var(--border)] bg-white p-2 text-sm"
      onToggle={event => { if (event.currentTarget.open) void open() }}>
      <summary className="cursor-pointer font-medium">비서 조사</summary>
      {research ? <div className="mt-2 space-y-2">
        <p className="whitespace-pre-wrap break-words">{research.text}</p>
        <ul className="list-disc pl-5">
          {research.sources.map(source => <li key={source.url}>
            <a href={source.url} target="_blank" rel="noreferrer" className="text-[var(--purple)] underline">{source.title}</a>
          </li>)}
        </ul><p>검색일 {research.date}</p>
      </div> : <p role="status" className="mt-2 text-[var(--text-3)]">{statuses[status] ?? statuses.unavailable}</p>}
    </details>
  )
}
