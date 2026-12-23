'use client'

import ErrorScreen from '@/components/shell/ErrorScreen'

// `retry` asks the server again. `reset` would only draw the same failure.
export default function RootError({ retry }: { retry: () => void }) {
  return <ErrorScreen full onRetry={retry} />
}
