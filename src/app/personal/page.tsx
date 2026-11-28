import Link from 'next/link'
import { ActivityPanel } from '@/components/personal/ActivityPanel'
import { IdeaLab } from '@/components/personal/IdeaLab'
import { FinanceLedger } from '@/components/personal/FinanceLedger'

export default function PersonalPage() {
  return (
    <main className="mx-auto max-w-4xl space-y-5 px-4 py-7 sm:px-6">
      <header>
        <Link href="/" className="text-sm font-semibold text-[var(--purple)]">플래너</Link>
        <h1 className="mt-2 text-2xl font-bold">개인 도구</h1>
      </header>
      <ActivityPanel />
      <FinanceLedger />
      <IdeaLab />
    </main>
  )
}
