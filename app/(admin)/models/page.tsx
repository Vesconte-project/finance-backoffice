import type { Metadata } from 'next'
import ReadPrompt from '@/components/customers/ReadPrompt'
import ModelList from '@/components/models/ModelList'
import LinkButton from '@/components/ui/LinkButton'
import PromptPanel from '@/components/ui/PromptPanel'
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
  if (reading.state === 'ok') return <ModelList pointers={reading.data} now={now} />
  return <ModelList pointers={[]} now={now} failed={reading.state === 'no_permission' || reading.state === 'not_served' || reading.state === 'not_found'
    ? <PromptPanel tone="empty" icon="minus" label="Not available" title="Models are not read here" description={GONE[reading.state]} action={<LinkButton href="/">Go home</LinkButton>} />
    : <ReadPrompt failure={reading} name="Production models" now={now} clearHref="/models" unavailable="The model registry did not answer or is not set up." />} />
}
