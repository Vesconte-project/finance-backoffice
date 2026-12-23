const NAMES: Partial<Record<string, string>> = { production: 'Production', preview: 'Preview', development: 'Development' }

/** Server only. The deployment this is, as Vercel names it. Null anywhere else: the shell says it is not known. */
export function environmentName(value = process.env.VERCEL_ENV): string | null {
  return NAMES[value ?? ''] ?? null
}
