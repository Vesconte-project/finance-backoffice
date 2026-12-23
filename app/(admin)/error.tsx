'use client'

import ErrorScreen from '@/components/shell/ErrorScreen'

/** A failed page keeps the shell around it. */
export default function PageError({ retry }: { retry: () => void }) {
  return <ErrorScreen onRetry={retry} />
}
