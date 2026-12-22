import type { NextConfig } from 'next'

// Where the old pages went, for `next.config.ts` (308). The first rule that matches wins,
// and Next adds the query of the old address to the new one.

type Redirect = Awaited<ReturnType<NonNullable<NextConfig['redirects']>>>[number]
const moved = (source: string, destination: string): Redirect => ({ source, destination, permanent: true })

// For when the new pages exist and the old ones are gone.
export const REDIRECTS: Redirect[] = [
  { ...moved('/relationship-map', '/universe/onboarding?source=frontier'), has: [{ type: 'query', key: 'tab', value: 'frontier' }] },
  moved('/relationship-map', '/data/atlas'),
  moved('/data-control', '/universe'),
  moved('/entity-layer', '/data/entities'),
  moved('/data-ops', '/data/jobs'),
  moved('/diagnostics', '/operations/system'),
  moved('/contracts', '/operations/system#contract'),
  moved('/research', '/access/private'),
  moved('/production/daily-inference', '/models'),
  moved('/production', '/models'),
]

// Only when the backend in production serves the administrative reads of one ticker and the
// administrators have their permissions: until then these pages are the only view of them.
export const TICKER_REDIRECTS: Redirect[] = ['/market-metrics', '/financial-statements', '/filings', '/earnings-events', '/corporate-actions'].map(source => moved(source, '/universe'))
