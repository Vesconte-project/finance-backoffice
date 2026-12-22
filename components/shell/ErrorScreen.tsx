'use client'

import Button from '@/components/ui/Button'
import PromptPanel from '@/components/ui/PromptPanel'
import MessageScreen from './MessageScreen'

/** Any failure can end here, so it blames neither the access nor the backend. */
export default function ErrorScreen({ full, onRetry }: { full?: boolean; onRetry: () => void }) {
  return (
    <MessageScreen full={full}>
      <PromptPanel
        tone="error" label="Error" headingLevel={1} announce title="This page could not be shown" description="Something failed while building it."
        action={<Button onClick={onRetry}>Try again</Button>}
      />
    </MessageScreen>
  )
}
