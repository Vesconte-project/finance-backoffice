'use client'

import { SignInButton, SignOutButton } from '@clerk/nextjs'
import Button from '@/components/ui/Button'
import type { AccessSituation } from './AccessScreen'

// Clerk clones its child to add the click, so the button is made here and not on the server.
export default function AccessAction({ situation }: { situation: AccessSituation }) {
  return situation === 'signed-out'
    ? <SignInButton><Button variant="primary">Sign in</Button></SignInButton>
    : <SignOutButton redirectUrl="/"><Button variant="primary">Sign out</Button></SignOutButton>
}
