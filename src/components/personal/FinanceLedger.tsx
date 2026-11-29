'use client'

import { useState } from 'react'
import { useUserId } from '@/context/UserContext'
import { useDeviceRecords } from './useDeviceRecords'

type Entry = {
  id: string
  date: string
  amount: number
  category: string
  memo: string
  kind: 'expense' | 'income'
}

const EMPTY: Entry[] = []
const EMPTY_BUDGETS: Record<string, number> = {}
const inputStyle = 'rounded-lg border border-[var(--border)] bg-white px-3 py-2'
const buttonStyle = 'rounded-lg border border-[var(--border)] bg-white px-3 py-2 text-sm font-semibold'
const won = new Intl.NumberFormat('ko-KR', { style: 'currency', currency: 'KRW' })
const koreanDate = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date())
const blank = (): Omit<Entry, 'id'> => ({ date: koreanDate(), amount: 0, category: '', memo: '', kind: 'expense' })

function validEntry(entry: unknown): entry is Entry {
  if (!entry || typeof entry !== 'object') return false
  const item = entry as Entry
  if (typeof item.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(item.date)) return false
  const parsed = new Date(item.date)
  return !Number.isNaN(+parsed) && parsed.toISOString().slice(0, 10) === item.date && typeof item.id === 'string' &&
    item.id.length > 0 && item.id.length <= 100 && Number.isSafeInteger(item.amount) && item.amount > 0 &&
    item.amount <= 10 ** 12 && typeof item.category === 'string' && !!item.category.trim() && item.category.length <= 40 &&
    typeof item.memo === 'string' && item.memo.length <= 300 && (item.kind === 'expense' || item.kind === 'income')
}

export function FinanceLedger() {
  const userId = useUserId()
  const { records, ready, error, change } = useDeviceRecords(`planr-finance-v1:${userId}`, EMPTY)
  const { records: budgets, ready: budgetsReady, change: changeBudgets } =
    useDeviceRecords(`planr-finance-budgets-v1:${userId}`, EMPTY_BUDGETS)
  const [month, setMonth] = useState(koreanDate().slice(0, 7))
  const [form, setForm] = useState(blank)
  const [editing, setEditing] = useState<string | null>(null)
  const [notice, setNotice] = useState('')
  const filtered = records.filter(item => item.date.slice(0, 7) === month)
    .sort((a, b) => b.date.localeCompare(a.date))
  const currentBudget = budgets[month] ?? 0
  const recentCategories = [...new Set(
    [...records].sort((a, b) => b.date.localeCompare(a.date)).filter(item => item.kind === form.kind).map(item => item.category),
  )].slice(0, 5)
  const expense = filtered.filter(item => item.kind === 'expense')
  const sum = (entries: Entry[]) => entries.reduce((total, item) => total + item.amount, 0)
  const byCategory = new Map<string, number>()
  for (const item of expense) byCategory.set(item.category, (byCategory.get(item.category) ?? 0) + item.amount)

  function exportBackup() {
    const file = new Blob([JSON.stringify({ version: 1, entries: records, budgets }, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(file)
    const link = document.createElement('a')
    link.href = url
    link.download = 'planr-finance-backup.json'
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  async function importBackup(file?: File) {
    if (!file) return
    try {
      if (file.size > 1024 * 1024) throw new Error()
      const backup = JSON.parse(await file.text())
      if (backup.version !== 1 || !Array.isArray(backup.entries) || !backup.entries.every(validEntry)) throw new Error()
      const importedBudgets = backup.budgets ?? {}
      if (typeof importedBudgets !== 'object' || importedBudgets === null || Array.isArray(importedBudgets) ||
          !Object.entries(importedBudgets).every(([period, value]) => /^\d{4}-(0[1-9]|1[0-2])$/.test(period) &&
            typeof value === 'number' && Number.isSafeInteger(value) && value > 0 && value <= 10 ** 12)) throw new Error()
      const incoming = (backup.entries as Entry[]).map(({ id, date, amount, category, memo, kind }) => ({ id, date, amount, category, memo, kind }))
      if (change(current => {
        const merged = new Map(incoming.map(item => [item.id, item]))
        for (const item of current) merged.set(item.id, item)
        return [...merged.values()]
      })) {
        if (Object.keys(importedBudgets).length && !changeBudgets(current => ({ ...importedBudgets, ...current }))) {
          setNotice('거래 기록을 병합했습니다. 월 예산을 복구하려면 백업을 다시 가져오세요.')
        } else setNotice('백업을 병합했습니다. 같은 ID와 월 예산은 이 기기의 기록을 사용했습니다.')
      }
    } catch {
      setNotice('올바른 Planr 가계부 백업 파일을 선택해 주세요.')
    }
  }

  return (
    <section className="rounded-[18px] border border-[var(--border)] bg-white p-5 sm:p-6">
      <h2 className="text-xl font-bold">가계부</h2>
      <p className="mt-1 text-sm text-[var(--text-3)]">이 브라우저에 수입과 지출을 직접 기록합니다.</p>
      <form className="my-5 grid gap-3 sm:grid-cols-2" onSubmit={event => {
        event.preventDefault()
        const item = { ...form, category: form.category.trim(), id: editing ?? crypto.randomUUID() }
        if (!validEntry(item)) { setNotice('날짜, 금액, 분류를 확인해 주세요.'); return }
        if (change(current => [...current.filter(row => row.id !== item.id), item])) {
          setEditing(null)
          setForm({ ...blank(), date: item.date })
          setMonth(item.date.slice(0, 7))
          setNotice('저장했습니다.')
        }
      }}>
        <label className="grid gap-1 text-sm">날짜<input className={inputStyle} type="date" required value={form.date} onChange={event => setForm({ ...form, date: event.target.value })} /></label>
        <label className="grid gap-1 text-sm">금액 (원)<input className={inputStyle} type="number" min="1" max="1000000000000" required value={form.amount || ''} onChange={event => setForm({ ...form, amount: Number(event.target.value) })} /></label>
        <label className="grid gap-1 text-sm">유형<select className={inputStyle} value={form.kind} onChange={event => setForm({ ...form, kind: event.target.value === 'income' ? 'income' : 'expense' })}><option value="expense">지출</option><option value="income">수입</option></select></label>
        <label className="grid gap-1 text-sm">분류<input className={inputStyle} required maxLength={40} value={form.category} onChange={event => setForm({ ...form, category: event.target.value })} /></label>
        <label className="grid gap-1 text-sm sm:col-span-2">메모<input className={inputStyle} maxLength={300} value={form.memo} onChange={event => setForm({ ...form, memo: event.target.value })} /></label>
        <div className="flex gap-2">
          <button className={buttonStyle} disabled={!ready}>{editing ? '수정 저장' : '기록 추가'}</button>
          {editing && <button type="button" className={buttonStyle} onClick={() => { setEditing(null); setForm(blank()) }}>취소</button>}
        </div>
        {!!recentCategories.length && <div aria-label="최근 사용한 분류" className="flex flex-wrap gap-2 sm:col-span-2">
          {recentCategories.map(name => <button type="button" className={buttonStyle} key={name}
            onClick={() => setForm({ ...form, category: name })}>{name}</button>)}
        </div>}
      </form>
      <p role="status" className="min-h-5 text-sm">{error || notice}</p>
      <div className="my-4 flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-sm">조회 월<input type="month" className={inputStyle} value={month} onChange={event => setMonth(event.target.value)} /></label>
        <button className={buttonStyle} onClick={exportBackup} disabled={!ready}>백업 저장</button>
        <label className={`${buttonStyle} cursor-pointer focus-within:outline`}>백업 가져오기<input className="sr-only" type="file" accept=".json,application/json" disabled={!ready} onChange={event => { void importBackup(event.target.files?.[0]); event.target.value = '' }} /></label>
      </div>
      <form className="my-3 flex flex-wrap items-end gap-2" key={month + ':' + currentBudget} onSubmit={event => {
        event.preventDefault()
        const formData = new FormData(event.currentTarget)
        const amount = Number(formData.get('budget'))
        if (!month || !Number.isSafeInteger(amount) || amount < 0 || amount > 10 ** 12) return
        if (changeBudgets(current => {
          const next = { ...current }
          if (amount) next[month] = amount
          else delete next[month]
          return next
        })) setNotice(amount ? '월 예산을 저장했습니다.' : '월 예산 설정을 해제했습니다.')
      }}>
        <label className="grid gap-1 text-sm">월 지출 예산 (원)<input name="budget" type="number" min="0" max="1000000000000"
          className={inputStyle} defaultValue={currentBudget || ''} placeholder="선택 항목" /></label>
        <button className={buttonStyle} disabled={!budgetsReady || !month}>예산 저장</button>
      </form>
      {currentBudget > 0 && <div className="mb-2 text-sm">
        <progress aria-label="월 예산 사용량" className="w-full max-w-72" max={currentBudget} value={Math.min(currentBudget, sum(expense))} />
        <p>예산 {won.format(currentBudget)} · {sum(expense) > currentBudget ? '초과' : '남은 예산'} {won.format(Math.abs(currentBudget - sum(expense)))}</p>
      </div>}
      <p className="font-semibold">지출 {won.format(sum(expense))} · 수입 {won.format(sum(filtered.filter(item => item.kind === 'income')))}</p>
      {!!byCategory.size && <ul aria-label="분류별 지출" className="my-2 flex flex-wrap gap-2 text-sm">{[...byCategory].sort((a, b) => b[1] - a[1]).map(([name, amount]) => <li className="rounded-full bg-[var(--surface-2)] px-3 py-1" key={name}>{name} {won.format(amount)}</li>)}</ul>}
      {filtered.length === 0 ? <p className="mt-4 text-sm text-[var(--text-3)]">선택한 달의 기록이 없습니다.</p> :
        <ul className="mt-4 divide-y divide-[var(--border)]">{filtered.map(item => (
          <li className="flex flex-wrap items-center gap-2 py-3 text-sm" key={item.id}>
            <div className="min-w-40 flex-1"><time>{item.date}</time> · {item.category}{item.memo && <p className="break-words text-[var(--text-3)]">{item.memo}</p>}</div>
            <strong>{item.kind === 'expense' ? '−' : '+'}{won.format(item.amount)}</strong>
            <button className={buttonStyle} aria-label={`${item.category} 복사 입력`} onClick={() => {
              const { id, ...copy } = item
              setEditing(null)
              setForm({ ...copy, date: koreanDate() })
              setNotice('같은 금액과 분류를 입력했습니다. 날짜를 확인한 뒤 추가하세요.')
            }}>복사</button>
            <button className={buttonStyle} aria-label={`${item.category} 수정`} onClick={() => { setEditing(item.id); setForm(item) }}>수정</button>
            <button className={buttonStyle} aria-label={`${item.category} 삭제`} onClick={() => {
              if (window.confirm('이 가계부 기록을 삭제할까요?') && change(current => current.filter(row => row.id !== item.id))) {
                if (editing === item.id) { setEditing(null); setForm(blank()) }
                setNotice('삭제했습니다.')
              }
            }}>삭제</button>
          </li>
        ))}</ul>}
    </section>
  )
}
