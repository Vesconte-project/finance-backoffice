import localFont from 'next/font/local'

// Files, sources and licences: app/fonts/README.md.
const plexSans = localFont({
  variable: '--font-plex-sans',
  display: 'swap',
  src: [
    { path: './IBMPlexSans-Regular.woff2', weight: '400', style: 'normal' },
    { path: './IBMPlexSans-Medium.woff2', weight: '500', style: 'normal' },
  ],
})

const plexMono = localFont({
  variable: '--font-plex-mono',
  display: 'swap',
  src: [
    { path: './IBMPlexMono-Regular.woff2', weight: '400', style: 'normal' },
    { path: './IBMPlexMono-Medium.woff2', weight: '500', style: 'normal' },
  ],
})

/** Class names for <html>: they define the two variables app/styles/tokens.css reads. */
export const fontVariables = `${plexSans.variable} ${plexMono.variable}`
