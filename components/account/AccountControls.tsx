'use client'

import { useSyncExternalStore } from 'react'
import { SignOutButton, useUser } from '@clerk/nextjs'
import Button from '@/components/ui/Button'
import MissingValue from '@/components/ui/MissingValue'
import SegmentedControl from '@/components/ui/SegmentedControl'
import { chooseTheme, parseTheme, type Theme } from '@/lib/ui/theme'

/** From the session of this person, in the browser. The backend has no names. */
export function AccountName() {
  return useUser().user?.fullName ?? <MissingValue reason="not_recorded" />
}

const THEMES = [{ value: 'system', label: 'System' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }] as const

// The top bar changes the theme too.
function watchTheme(onChange: () => void) {
  const observer = new MutationObserver(onChange)
  observer.observe(document.documentElement, { attributeFilter: ['data-theme'] })
  return () => observer.disconnect()
}

/** `initial`: the choice in the cookie. */
export function ThemeChoice({ initial }: { initial: Theme | undefined }) {
  const theme = useSyncExternalStore(watchTheme, () => parseTheme(document.documentElement.dataset.theme) ?? 'system', () => initial ?? 'system')
  return <SegmentedControl<'system' | Theme> label="Theme" options={THEMES} value={theme} onChange={value => chooseTheme(value === 'system' ? null : value)} />
}

export function SignOut() {
  return <SignOutButton redirectUrl="/"><Button>Sign out</Button></SignOutButton>
}
