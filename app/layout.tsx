import type { Metadata } from 'next'
import { cookies } from 'next/headers'
import { ClerkProvider } from '@clerk/nextjs'
import { fontVariables } from '@/app/fonts'
import { THEME_COOKIE, parseTheme } from '@/lib/ui/theme'
import './styles/tokens.css'
import './styles/base.css'
import './globals.css'

export const metadata: Metadata = {
  title: { default: 'Vesconte Backoffice', template: '%s · Vesconte Backoffice' },
  description: 'Internal operations for Vesconte administrators.',
  robots: { index: false, follow: false },
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Read on the server, so the first paint has the right theme without an inline script.
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value)
  return (
    <html lang="en" className={fontVariables} data-theme={theme}>
      <body><ClerkProvider>{children}</ClerkProvider></body>
    </html>
  )
}
