'use client'

export function formatUnknown(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—'
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  return JSON.stringify(value)
}

export function JsonBlock({ value }: { value: unknown }) {
  return <pre>{JSON.stringify(value, null, 2)}</pre>
}

export function EvidenceGap({
  reason,
  expected,
  title = 'Evidence not wired yet',
}: {
  reason?: React.ReactNode
  expected?: React.ReactNode
  title?: string
}) {
  return (
    <div className="evidence-gap" role="note">
      <strong>{title}</strong>
      <div>{reason || 'The backend did not return evidence for this surface.'}</div>
      {expected ? <div className="small">Expected: {expected}</div> : null}
    </div>
  )
}

export function ApiErrorBox({ error }: { error: string | null }) {
  if (!error) return null
  return <div className="error">{error}</div>
}
