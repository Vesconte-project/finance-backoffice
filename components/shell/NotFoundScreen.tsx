import LinkButton from '@/components/ui/LinkButton'
import PromptPanel from '@/components/ui/PromptPanel'
import MessageScreen from './MessageScreen'

export default function NotFoundScreen({ full }: { full?: boolean }) {
  return (
    <MessageScreen full={full}>
      <PromptPanel
        tone="empty" icon="minus" label="Not found" headingLevel={1} title="No page at this address" description="The address may have changed."
        action={<LinkButton href="/">Go home</LinkButton>}
      />
    </MessageScreen>
  )
}
