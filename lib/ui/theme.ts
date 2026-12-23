export type Theme = 'light' | 'dark'

export const THEME_COOKIE = 'vesconte_theme'

const ONE_YEAR_SECONDS = 31_536_000

/** Anything but a known theme means no choice: the system theme applies. */
export function parseTheme(value: unknown): Theme | undefined {
  return value === 'light' || value === 'dark' ? value : undefined
}

/** The theme on screen now, chosen or from the system. Browser only. */
export function currentTheme(): Theme {
  return parseTheme(document.documentElement.dataset.theme)
    ?? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
}

/**
 * Applies the choice to the open page and stores it for the next request, where
 * app/layout.tsx reads it on the server. `null` goes back to the system. Browser only.
 */
export function chooseTheme(theme: Theme | null): void {
  const secure = window.location.protocol === 'https:' ? '; Secure' : ''
  const age = theme === null ? 0 : ONE_YEAR_SECONDS
  document.cookie = `${THEME_COOKIE}=${theme ?? ''}; Path=/; Max-Age=${age}; SameSite=Lax${secure}`
  if (theme === null) delete document.documentElement.dataset.theme
  else document.documentElement.dataset.theme = theme
}
