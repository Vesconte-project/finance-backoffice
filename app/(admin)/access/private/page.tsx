import type { Metadata } from 'next'
import PrivateAccess from '@/components/access/PrivateAccess'
import MessageScreen from '@/components/shell/MessageScreen'
import LinkButton from '@/components/ui/LinkButton'
import ObjectPage from '@/components/ui/ObjectPage'
import PromptPanel from '@/components/ui/PromptPanel'
import { can } from '@/lib/admin-api/server'
import { requireAdminUser } from '@/lib/admin-auth'

export const metadata: Metadata = { title: 'Private access' }

// The address is never read: a link cannot fill the form.
export default async function PrivateAccessPage() {
  await requireAdminUser()
  if (await can('resource-access')) return <ObjectPage header={null}><PrivateAccess /></ObjectPage>
  return <MessageScreen><PromptPanel tone="warning" icon="lock" label="No permission" title="You can't open private resources" description="Ask the owner for this permission." detail="administration.resource-access" action={<LinkButton href="/">Go home</LinkButton>} /></MessageScreen>
}
