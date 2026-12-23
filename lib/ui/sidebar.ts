/** Read by the server, so the first paint already has the chosen width. */
export const SIDEBAR_COOKIE = 'vesconte_sidebar'

const ONE_YEAR_SECONDS = 31_536_000

/** Anything but `rail` is the full sidebar. */
export function parseSidebarCollapsed(value: unknown): boolean {
  return value === 'rail'
}

/** Browser only. */
export function storeSidebarCollapsed(collapsed: boolean): void {
  const secure = window.location.protocol === 'https:' ? '; Secure' : ''
  document.cookie = `${SIDEBAR_COOKIE}=${collapsed ? 'rail' : 'full'}; Path=/; Max-Age=${ONE_YEAR_SECONDS}; SameSite=Lax${secure}`
}
