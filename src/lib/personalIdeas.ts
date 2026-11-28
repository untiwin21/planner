import { resolve, join } from 'node:path'
import { readFile } from 'node:fs/promises'

export const IDEA_ID = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/

export function localIdeasDirectory(request: Request, writing = false) {
  const directory = process.env.PLANR_IDEAS_DIR
  if (!directory || process.env.VERCEL) return null
  const host = request.headers.get('host')
  if (!host || !/^(?:localhost|127\.0\.0\.1)(?::\d{1,5})?$/.test(host)) return null
  if (writing && request.headers.get('origin') !== `http://${host}`) return null
  return resolve(directory, 'ideas')
}

export async function readIdea(directory: string, id: string) {
  const folder = join(directory, id)
  const input = JSON.parse(await readFile(join(folder, 'input.json'), 'utf8'))
  let output = { status: 'queued' }
  try {
    output = JSON.parse(await readFile(join(folder, 'result.json'), 'utf8'))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }
  const { title, description, createdAt } = input
  return { id, title, description, createdAt, ...output }
}
