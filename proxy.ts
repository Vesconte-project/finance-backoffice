import { clerkMiddleware, createRouteMatcher } from '@clerk/nextjs/server'
import type { NextFetchEvent, NextRequest } from 'next/server'
import { errorResponse } from '@/lib/admin-api/http'
import { AdminApiError } from '@/lib/admin-api/upstream'

const isPublicRoute = createRouteMatcher(['/sign-in(.*)', '/sign-up(.*)'])
const isApiRoute = (request: NextRequest) => /^\/api(?:\/|$)/.test(request.nextUrl.pathname)

const withSession = clerkMiddleware(async (auth, request) => {
  if (isApiRoute(request)) {
    if (!(await auth()).userId) return errorResponse(new AdminApiError(401))
  } else if (!isPublicRoute(request)) await auth.protect()
})

// An API route answers in JSON even where Clerk would redirect to renew a session:
// a fetch cannot follow that redirect.
export default async function proxy(request: NextRequest, event: NextFetchEvent) {
  const response = await withSession(request, event)
  return isApiRoute(request) && response?.headers.has('location') ? errorResponse(new AdminApiError(401)) : response
}

export const config = {
  matcher: ['/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)', '/(api|trpc)(.*)'],
}
