// The one entry that owns a path: the longest href that is the path itself or a
// parent segment of it, so /data-control never marks /data and a child page does
// not mark its parent entry too.
export function activeNavigationHref(pathname: string, hrefs: string[]): string | null {
  return hrefs.filter(href => pathname === href || (href !== '/' && pathname.startsWith(`${href}/`)))
    .sort((a, b) => b.length - a.length)[0] ?? null
}
