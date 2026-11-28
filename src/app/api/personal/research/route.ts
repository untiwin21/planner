import { createAssistantRunner } from '@/lib/plannerAssistant'
import { kstDate } from '@/lib/activitySummary'
import { boundedJson, noCache, personalServer } from '@/lib/personalServer'
import { runTaskResearch } from '@/lib/taskResearch'
import type { Task } from '@/types'

export const dynamic = 'force-dynamic'
export const maxDuration = 40

export async function POST(request: Request) {
  try {
    const auth = await personalServer(request)
    if (!auth) return noCache({ status: 'unauthorized' }, 401)
    if (process.env.PLANNER_ENABLE_WEB_RESEARCH !== '1') return noCache({ status: 'disabled' })
    const apiKey = process.env.OPENAI_API_KEY
    if (!apiKey) return noCache({ status: 'unavailable' }, 503)
    const body = await boundedJson(request, 500).catch(() => null)
    if (typeof body?.id !== 'string' || body.id.length > 100 ||
        typeof body.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(body.date)) return noCache({ status: 'invalid' }, 400)
    const run = createAssistantRunner(auth.db, auth.owner, undefined, true)
    const plan = await run('planner_read', { from: body.date, to: body.date }) as { days?: Array<{ date: string; tasks: Task[] }> }
    const task = plan.days?.find(day => day.date === body.date)?.tasks?.find((item: Task) => item.id === body.id)
    if (!task) return noCache({ status: 'needs_input' }, 404)
    return noCache(await runTaskResearch(auth.db, auth.owner, task, kstDate(), apiKey))
  } catch {
    return noCache({ status: 'unavailable' }, 503)
  }
}
