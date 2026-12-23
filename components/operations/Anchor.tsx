'use client'

import { useEffect, useRef, type ReactNode } from 'react'

/** A section that the address can name. It arrives after the browser looked for it, so it goes there itself. */
export default function Anchor({ id, className, children }: { id: string; className?: string; children: ReactNode }) {
  const section = useRef<HTMLDivElement>(null)
  useEffect(() => { if (window.location.hash === `#${id}`) section.current?.scrollIntoView() }, [id])
  return <div ref={section} id={id} className={className}>{children}</div>
}
