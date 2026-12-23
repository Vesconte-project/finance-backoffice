'use client'

import dynamic from 'next/dynamic'

// An import() on the server does not split what the browser downloads: Next sends every client
// component of a layout with it. This one does, so a refused person never gets the navigation.
export default dynamic(() => import('./AdminShell'))
