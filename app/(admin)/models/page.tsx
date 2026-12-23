import type { Metadata } from 'next'
import ModelList from '@/components/models/ModelList'
import LinkButton from '@/components/ui/LinkButton'
import PromptPanel from '@/components/ui/PromptPanel'
import Unread from '@/components/ui/Unread'
import WaitAndRead from '@/components/ui/WaitAndRead'
import { requireAdminUser } from '@/lib/admin-auth'
import { parsePointers } from '@/lib/models/pointers'
import { readState } from '@/lib/ops/read'

export const metadata: Metadata = { title: 'Models' }

// The old registry is on its way out, so a missing permission or route is not something to ask for.
const GONE = { no_permission: "This account can't read the old registry.", not_served: 'This backend no longer serves the old registry.', not_found: 'This backend no longer serves the old registry.' }

export default async function ModelsPage() {
  const admin = await requireAdminUser()
  const now = new Date().toISOString()
  const reading = await readState('models.active-pointers', {}, parsePointers, admin)
  const gone = reading.state === 'no_permission' || reading.state === 'not_served' || reading.state === 'not_found'
  return (
    <>
      <WaitAndRead readings={[reading]} />
      {reading.state === 'ok' ? <ModelList pointers={reading.data} now={now} /> : <ModelList pointers={[]} now={now} failed={gone
        ? <PromptPanel tone="empty" icon="minus" label="Not available" title="Models are not read here" description={GONE[reading.state]} action={<LinkButton href="/">Go home</LinkButton>} />
        : <Unread form="page" name="Production models" reading={reading} unavailable="The model registry did not answer or is not set up." />} />}
    </>
  )
}
