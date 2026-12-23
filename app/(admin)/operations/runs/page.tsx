import type { Metadata } from 'next'
import RunList from '@/components/operations/RunList'
import MessageScreen from '@/components/shell/MessageScreen'
import { ShellData } from '@/components/shell/ShellContext'
import Unread from '@/components/ui/Unread'
import WaitAndRead from '@/components/ui/WaitAndRead'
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
      <WaitAndRead readings={[runs]} />
      {runs.state === 'ok' ? <RunList page={runs.data} now={now} selected={first(selected)} flow={first(flow)} /> : <MessageScreen><Unread form="page" name="Runs" reading={runs} /></MessageScreen>}
    </>
  )
}
