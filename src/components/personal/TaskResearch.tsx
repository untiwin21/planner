import type { Task } from '@/types'
import { ResearchPreview } from './ResearchPreview'

const gov = 'https://www.gov.kr/mw/AA020InfoCappView.do?CappBizCD='
const sources = [
  {
    matches: /(?:주민등록|등본|초본).*(?:등본|초본|발급)|(?:등본|초본)\s*(?:떼기|받기)/,
    name: '주민등록표 등본·초본 발급',
    code: '13100000015',
    preparation: '온라인은 본인 인증 수단, 방문은 신분증을 준비합니다. 대리 발급은 별도 서류를 확인합니다.',
    fee: '온라인 무료. 일반 방문 발급은 1통 400원.',
    processing: '공식 처리 기준은 근무시간 내 즉시(3시간 이내). 실작업과 방문 대기 시간은 미확인.',
    steps: ['제출처가 요구하는 등본·초본 종류와 표시 항목을 확인합니다.', '공식 신청 페이지에서 인터넷 또는 방문 발급을 선택합니다.', '필요한 항목을 지정하고 발급본을 확인합니다.'],
  },
  {
    matches: /전입\s*신고/,
    name: '전입신고',
    code: '13100000016',
    preparation: '온라인은 본인 인증 수단과 새 주소를 확인합니다. 방문은 신청인 신분증과 해당 유형의 구비서류를 확인합니다.',
    fee: '무료.',
    processing: '공식 처리 기준은 근무시간 내 즉시(3시간 이내). 세대주 확인과 실작업·방문 대기는 상황에 따라 달라집니다.',
    steps: ['새 주소와 함께 이동할 세대원을 확인합니다.', '공식 안내에서 본인 온라인 신고 대상인지 또는 방문 대상인지 확인합니다.', '해당 유형을 선택하고 요구되는 세대주 확인 여부를 확인합니다.'],
  },
  {
    matches: /여권.*(?:재발급|갱신|신청|발급)/,
    name: '여권 발급·재발급',
    code: '12600000001',
    preparation: '여권 사진과 신분증을 준비합니다. 유효한 기존 여권이 있으면 지참 여부도 확인합니다.',
    fee: '국내 10년 복수여권 52,000원, 잔여유효기간 재발급 27,000원 등 유형별로 다릅니다.',
    processing: '처리 기간은 유형과 접수기관에 따라 달라집니다. 방문 이동과 대기 시간은 미확인.',
    steps: ['첫 여권인지 기존 전자여권 재발급인지 확인합니다.', '정부24에서 신청 자격과 수수료를 확인합니다. 첫 발급은 접수기관 방문이 필요합니다.', '접수 가능한 창구와 수령 절차를 확인합니다.'],
  },
]

export function TaskResearch({ task, date }: { task: Task; date: string }) {
  if (task.category_name.trim().toLowerCase() !== 'task' || task.done || task.discarded || task.deleted_at || task.actual_only) return null
  const matched = sources.filter(source => source.matches.test(task.text))
  const guide = matched.length === 1 ? matched[0] : null
  if (!guide) return <ResearchPreview key={task.id + ':' + task.text} id={task.id} date={date} />
  return (
    <details className="mr-2 flex-1 rounded-lg border border-[var(--border)] bg-white p-2 text-sm">
      <summary className="cursor-pointer font-medium">비서 조사 · {guide ? '공식 안내 확인' : '사용자 확인 필요'}</summary>
      {guide ? <div className="mt-2 space-y-2">
        <p className="font-semibold">{guide.name}</p>
        <p><strong>준비물</strong> {guide.preparation}</p>
        <p><strong>비용</strong> {guide.fee}</p>
        <p><strong>소요 시간</strong> {guide.processing}</p>
        <ol className="list-decimal space-y-1 pl-5">{guide.steps.map(step => <li key={step}>{step}</li>)}</ol>
        <p><strong>문의</strong> 정부24 1588-2188 · 정부민원안내 110</p>
        <p><a className="text-[var(--purple)] underline" href={gov + guide.code} target="_blank" rel="noreferrer">정부24 공식 안내 및 신청</a> · 확인일 2026-11-28</p>
      </div> : <p className="mt-2 text-[var(--text-3)]">공식 안내를 확인할 수 있는 민원명 또는 담당 기관이 필요합니다. 준비물, 비용과 소요 시간은 미확인입니다.</p>}
    </details>
  )
}
