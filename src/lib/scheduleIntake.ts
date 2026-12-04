import type { ScheduleDetails, Task } from '@/types'
import { validTime } from './scheduleConflicts'
import { validateScheduleDetails } from './scheduleDetails'

type Input = Record<string, unknown>
function key(value: unknown) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_.:@/+\-=]{1,300}$/.test(value))
    throw new Error('일정 출처의 고정 ID가 필요합니다.')
  return value
}

async function digest(parts: unknown) {
  const bytes = new TextEncoder().encode(JSON.stringify(parts))
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), byte => byte.toString(16).padStart(2, '0')).join('')
}

function sourceLink(value: unknown) {
  if (typeof value !== 'string' || value.length > 2048) throw new Error('받은 메일 원문 링크가 필요합니다.')
  let url: URL
  try { url = new URL(value) } catch { throw new Error('받은 메일 원문 링크가 필요합니다.') }
  const gmail = url.hostname === 'mail.google.com' && url.pathname.startsWith('/mail/')
  const outlook = (url.hostname === 'outlook.office.com' || url.hostname === 'outlook.live.com' || url.hostname === 'outlook.office365.com') && url.pathname.startsWith('/mail/')
  if (url.origin !== `https://${url.hostname}` || url.username || url.password || !(gmail || outlook))
    throw new Error('지원하는 메일 서비스의 HTTPS 원문 링크만 저장할 수 있습니다.')
  return value
}

export async function prepareScheduleIntake(input: Input, ds: string) {
  const origin = input.intake as Input
  if (!origin || typeof origin !== 'object' || Array.isArray(origin) ||
    Object.keys(origin).some(k => !['kind', 'account_key', 'record_key', 'item_key'].includes(k)) ||
    (origin.kind !== 'mail' && origin.kind !== 'user'))
    throw new Error('일정 출처가 올바르지 않습니다.')
  if (['task_id', 'expected_updated_at', 'allow_conflict', 'done', 'category_id'].some(k => input[k] !== undefined))
    throw new Error('출처 가져오기는 새 일정 전용입니다.')
  if (input.kind !== 'schedule' && input.kind !== 'deadline')
    throw new Error('출처 가져오기는 일정·데드라인만 지원합니다.')
  if (typeof input.text !== 'string' || !input.text.trim() || input.text.length > 1000)
    throw new Error('제목이 필요합니다.')
  if (input.important !== undefined && typeof input.important !== 'boolean')
    throw new Error('중요 일정 표시는 boolean이어야 합니다.')
  const kind = input.kind
  const details: ScheduleDetails = validateScheduleDetails(input.schedule_details ?? {})
  const expectedKind = kind === 'schedule' ? 'event' : 'deadline'
  if ((details.kind !== undefined && details.kind !== expectedKind) ||
      (details.timing !== undefined && details.timing !== 'exact'))
    throw new Error('날짜와 종류가 확정된 일정만 저장할 수 있습니다.')
  if (kind === 'deadline' && (input.start_time !== undefined || input.end_time !== undefined))
    throw new Error('마감 시각은 schedule_details.due_time으로 지정하세요.')
  if (kind === 'schedule') {
    if ((input.start_time !== undefined && !validTime(input.start_time)) ||
        (input.end_time !== undefined && (!validTime(input.end_time) || !input.start_time || input.start_time === input.end_time)) ||
        !!details.due_time)
      throw new Error('일정의 시각을 확인하세요.')
  }
  const accountKey = origin.kind === 'mail' ? key(origin.account_key) : ''
  if (origin.kind === 'user' && origin.account_key !== undefined)
    throw new Error('메일함 ID는 받은 메일 일정에만 사용합니다.')
  if (origin.kind === 'mail') details.source_url = sourceLink(details.source_url)
  const taskId = 'intake-' + await digest([origin.kind, accountKey, key(origin.record_key), key(origin.item_key)])
  const visibility = details.visibility ?? (origin.kind === 'mail' ? 'public' : 'private')
  const fingerprint = await digest([ds, kind, input.text.trim(), input.start_time ?? '', input.end_time ?? '', details.due_time ?? '', visibility])
  return { taskId, fingerprint, details: { ...details, kind: expectedKind, timing: 'exact', visibility, intake_origin: origin.kind } as ScheduleDetails }
}

export function priorIntakeResult(task: Task, existingDate: string, fingerprint: string, requestedDate: string) {
  if (task.deleted_at) return { saved: false, review_required: true, reason: 'deleted', date: existingDate, task_id: task.id } as const
  if (existingDate !== requestedDate || task.intake_fingerprint !== fingerprint)
    return { saved: false, review_required: true, reason: 'changed', date: existingDate, task_id: task.id } as const
  return { saved: true, existing: true, date: existingDate, task } as const
}
