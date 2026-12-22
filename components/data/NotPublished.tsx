import PromptPanel from '@/components/ui/PromptPanel'

export default function NotPublished() {
  return <PromptPanel tone="warning" label="Not published" title="No entities are published" description="The entity layer has no published batch." />
}
