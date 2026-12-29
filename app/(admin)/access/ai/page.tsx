import type { Metadata } from 'next'
import AiSwitches, { AiSwitchesFailed } from '@/components/access/AiSwitches'
import Unread from '@/components/ui/Unread'
import WaitAndRead from '@/components/ui/WaitAndRead'
import { requireAdminUser } from '@/lib/admin-auth'
import { parseAiSwitches } from '@/lib/answers/ai-switches'
import { readState } from '@/lib/ops/read'
import { environmentName } from '@/lib/ui/environment'

export const metadata: Metadata = { title: 'AI access' }

export default async function AiAccessPage() {
  const admin = await requireAdminUser()
  const reading = await readState('ai-access.switches', {}, parseAiSwitches, admin)
  return (
    <>
      <WaitAndRead readings={[reading]} />
      {reading.state === 'ok' ? <AiSwitches answer={reading.data} environment={environmentName()} now={new Date().toISOString()} />
        : <AiSwitchesFailed prompt={<Unread form="page" name="AI access" reading={reading} />} />}
    </>
  )
}
