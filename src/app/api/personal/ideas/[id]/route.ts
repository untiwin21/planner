import { readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { IDEA_ID, localIdeasDirectory } from '@/lib/personalIdeas'

type Context = { params: Promise<{ id: string }> }
export const dynamic = 'force-dynamic'

export async function GET(request: Request, context: Context) {
  const directory = localIdeasDirectory(request)
  const { id } = await context.params
  if (!directory || !IDEA_ID.test(id)) return new Response(null, { status: 404 })
  try {
    const html = await readFile(join(directory, id, 'preview.html'), 'utf8')
    return new Response(html, { headers: {
      'content-type': 'text/html; charset=utf-8',
      'content-security-policy': "sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'none'; form-action 'none'; base-uri 'none'",
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    } })
  } catch {
    return new Response(null, { status: 404 })
  }
}

export async function DELETE(request: Request, context: Context) {
  const directory = localIdeasDirectory(request, true)
  const { id } = await context.params
  if (!directory || !IDEA_ID.test(id)) return new Response(null, { status: 404 })
  try {
    await rm(join(directory, id), { recursive: true, force: true })
    return new Response(null, { status: 204 })
  } catch {
    return Response.json({ error: '로컬 작업을 삭제할 수 없습니다.' }, { status: 500 })
  }
}
