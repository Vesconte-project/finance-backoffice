'use client'

import Button from '@/components/ui/Button'
import { useUrlParams, type ListMode } from '@/lib/ui/use-url-params'

/** Takes filters out of the address. The button goes away with its message, so the first filter around takes the focus. */
export default function ClearButton({ params, mode = 'browser' }: { params: readonly string[]; mode?: ListMode }) {
  const { change } = useUrlParams()
  return (
    <Button onClick={({ currentTarget }) => {
      currentTarget.closest('section[aria-labelledby], [data-work]')?.querySelector<HTMLElement>('input, select')?.focus()
      change(Object.fromEntries([...params, 'offset'].map(param => [param, null])), { mode })
    }}>Clear filters</Button>
  )
}
