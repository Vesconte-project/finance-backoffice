import type { Metadata } from 'next'
import { ReadingPage } from '@/components/operations/Reading'
import RunList from '@/components/operations/RunList'
import { ShellData } from '@/components/shell/ShellContext'
import { requireAdminUser } from '@/lib/admin-auth'
import { readRunsPage } from '@/lib/operations/readings'
import { answerSource } from '@/lib/ops/sources'

export const metadata: Metadata = { title: 'Runs' }

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdminUser()
  const [runs, { selected, flow }] = await Promise.all([readRunsPage(), searchParams])
  const now = new Date().toISOString(), first = (value: string | string[] | undefined) => [value].flat()[0] || null
  return (
    <>
      <ShellData sources={[runs.state === 'ok' ? { id: 'runs', label: 'Runs', state: 'read', readAt: runs.data.generatedAt } : answerSource('runs', 'Runs', runs)]} />
      {runs.state === 'ok' ? <RunList page={runs.data} now={now} selected={first(selected)} flow={first(flow)} /> : <ReadingPage name="Runs" failure={runs} />}
    </>
  )
}
