import type { ReactNode } from 'react'

/** What React draws as a blank, and NaN. Zero is a value. */
export function isMissing(value: ReactNode): boolean {
  return value === null || value === undefined || typeof value === 'boolean' || Number.isNaN(value)
    || (typeof value === 'string' && value.trim() === '')
    || (Array.isArray(value) && value.every(isMissing))
}
