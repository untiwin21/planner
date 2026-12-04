import Link from 'next/link'

/** Preserve old bookmarks without keeping a separate Planner report view. */
export default function LifePage() {
  return (
    <main className="mx-auto max-w-xl space-y-4 px-5 py-10">
      <h1 className="text-xl font-bold">LIFE 보고는 My Vision 비서실에서 봐요</h1>
      <p>수면·컨디션과 타임라인은 기존 플래너에 그대로 기록하면 돼요.</p>
      <div className="flex flex-wrap gap-4 text-sm font-semibold text-[var(--purple)]">
        <Link href="/">← 플래너</Link>
        <a href="https://vision-board-navy.vercel.app/#assistants">My Vision 비서실</a>
      </div>
    </main>
  )
}
