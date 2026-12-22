import type { Metadata } from 'next'
import NotInThisList from '@/components/operations/NotInThisList'
import PipelineList from '@/components/operations/PipelineList'
import { ReadingPage } from '@/components/operations/Reading'
import { ShellData } from '@/components/shell/ShellContext'
import { requireAdminUser } from '@/lib/admin-auth'
import { navigationCounts } from '@/lib/ops/counters'
import { readPipelines } from '@/lib/ops/shell-readings'
import { pipelineSources } from '@/lib/ops/sources'

export const metadata: Metadata = { title: 'Pipelines' }

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdminUser()
  const now = new Date().toISOString()
  const [pipelines, { selected }] = await Promise.all([readPipelines(), searchParams])
  return (
    <>
      <ShellData counts={navigationCounts({ pipelines })} sources={pipelineSources(pipelines)} />
      {pipelines.state === 'ok'
        ? <PipelineList answer={pipelines.data} now={now} selected={[selected].flat()[0] || null} />
        : <ReadingPage name="Pipelines" failure={pipelines}><NotInThisList answer={null} now={now} /></ReadingPage>}
    </>
  )
}
