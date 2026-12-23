import type { ReactNode } from 'react'
import './old.css'

// The five old pages of one ticker, with their own sheet. They stay until the tabs of
// `/tickers/[symbol]` can read the same data in production: see `TICKER_REDIRECTS`.
export default function OldPagesLayout({ children }: { children: ReactNode }) {
  return <div className="old-pages" data-theme="light"><div className="container main">{children}</div></div>
}
