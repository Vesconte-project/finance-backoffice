import type { ReactNode } from 'react'
import './old.css'

// The pages that the new ones replace, at their addresses and with their own sheet. A new
// page takes the place of one of them when that one is deleted from this folder.
export default function OldPagesLayout({ children }: { children: ReactNode }) {
  return <div className="old-pages" data-theme="light"><div className="container main">{children}</div></div>
}
