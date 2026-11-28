import { persistMinutes, validMinutes } from '@/lib/activitySummary'
import { boundedJson, noCache, personalServer } from '@/lib/personalServer'

export const dynamic = 'force-dynamic'
export async function POST(request: Request) {
  try {
    const auth = await personalServer(request)
    if (!auth) return noCache({ saved: false }, 401)
    const data = await boundedJson(request, 24000).catch(() => null)
    if (!Array.isArray(data) || !data.length || data.length > 8 || !data.every(item => validMinutes(item))) {
      return noCache({ saved: false }, 400)
    }
    for (const row of data) await persistMinutes(auth.db, auth.owner, row)
    return noCache({ saved: true })
  } catch {
    return noCache({ saved: false }, 503)
  }
}
