'use client'

import { useEffect } from 'react'
import { useUrlParams } from '@/lib/ui/use-url-params'

/** Takes a key that names nothing out of the address, so that no panel opens for it. */
export default function ForgetSelected() {
  const { change } = useUrlParams()
  useEffect(() => change({ selected: null }, { mode: 'browser' }), [change])
  return null
}
