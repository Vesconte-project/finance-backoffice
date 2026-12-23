import PromptPanel from '@/components/ui/PromptPanel'

/** A source that should have rows and gave none. */
export default function NoRows({ title }: { title: string }) {
  return <PromptPanel tone="warning" label="No rows" title={title} description="Check permissions." />
}
