'use client'

import { useTransition } from 'react'
import { useRouter } from 'next/navigation'
import Button, { type ButtonVariant } from '@/components/ui/Button'

/** Reads the page again. */
export default function RefreshButton({ children = 'Try again', variant }: { children?: string; variant?: ButtonVariant }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  return <Button variant={variant} pending={pending} pendingLabel="Reading" onClick={() => start(() => router.refresh())}>{children}</Button>
}
