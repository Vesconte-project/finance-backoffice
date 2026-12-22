'use client'

import { useUser } from '@clerk/nextjs'
import { readOperation } from '@/lib/admin-api/client'
import { parseTickerIndex } from '@/lib/answers/tickers-index'
import type { PaletteItem } from '@/lib/ui/palette'
import AppShell, { type AppShellProps } from './AppShell'

export async function loadTickers(): Promise<PaletteItem[]> {
  const { items } = parseTickerIndex(await readOperation('market.index', {}))
  return items.map(({ symbol, name }) => ({ type: 'Ticker', name: name ?? symbol, identifier: symbol, href: `/tickers/${encodeURIComponent(symbol)}` }))
}

/** The shell with what only the browser has: the name in the Clerk session and the ticker index. */
export default function AdminShell(props: Omit<AppShellProps, 'accountName' | 'loadIndex'>) {
  const { user } = useUser()
  return <AppShell {...props} accountName={user?.fullName ?? null} loadIndex={loadTickers} />
}
