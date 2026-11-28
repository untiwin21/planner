import { mkdir, readdir, rm, writeFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { IDEA_ID, localIdeasDirectory, readIdea } from '@/lib/personalIdeas'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const directory = localIdeasDirectory(request)
  if (!directory) return Response.json({ available: false })
  try {
    const names = await readdir(directory, { withFileTypes: true }).catch(error => {
      if (error.code === 'ENOENT') return []
      throw error
    })
    const values = await Promise.allSettled(names.filter(item => item.isDirectory() && IDEA_ID.test(item.name))
      .map(item => readIdea(directory, item.name)))
    const ideas = values.flatMap(item => item.status === 'fulfilled' ? [item.value] : [])
    return Response.json({ available: true, ideas: ideas.sort((a, b) => b.createdAt.localeCompare(a.createdAt)) })
  } catch {
    return Response.json({ error: '로컬 작업 폴더를 읽을 수 없습니다.' }, { status: 500 })
  }
}

export async function POST(request: Request) {
  const directory = localIdeasDirectory(request, true)
  if (!directory) return Response.json({ error: '로컬 Idea Lab에서만 처리할 수 있습니다.' }, { status: 403 })
  let input
  try {
    const text = await request.text()
    if (Buffer.byteLength(text) > 24_000) return Response.json({ error: '텍스트가 너무 깁니다.' }, { status: 413 })
    input = JSON.parse(text)
  } catch {
    return Response.json({ error: '요청 형식을 확인해 주세요.' }, { status: 400 })
  }
  const title = typeof input?.title === 'string' ? input.title.trim() : ''
  const description = typeof input?.description === 'string' ? input.description.trim() : ''
  const notes = typeof input?.notes === 'string' ? input.notes.trim() : ''
  if (!title || title.length > 120 || !description || description.length > 2000 || notes.length > 5000) {
    return Response.json({ error: '제목·설명·첨부 텍스트 길이를 확인해 주세요.' }, { status: 400 })
  }
  const id = randomUUID()
  const target = join(directory, id)
  try {
    await mkdir(directory, { recursive: true, mode: 0o700 })
    await mkdir(target, { mode: 0o700 })
    try {
      const { rename } = await import('node:fs/promises')
      await writeFile(join(target, 'input.tmp'), JSON.stringify({ title, description, notes, createdAt: new Date().toISOString() }), { flag: 'wx', mode: 0o600 })
      await rename(join(target, 'input.tmp'), join(target, 'input.json'))
    } catch (error) {
      await rm(target, { recursive: true, force: true })
      throw error
    }
  } catch {
    return Response.json({ error: '아이디어를 로컬에 저장하지 못했습니다.' }, { status: 500 })
  }
  return Response.json({ id, status: 'queued' }, { status: 201 })
}
