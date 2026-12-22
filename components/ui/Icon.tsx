import {
  Activity, ArrowDown, ArrowUp, Box, Check, ChevronDown, ChevronLeft, ChevronRight, Contrast, Copy, Database,
  Ellipsis, ExternalLink, Hourglass, House, Inbox, Lock, Menu, Minus, PanelLeft, Plus, Search, ShieldCheck,
  TextAlignStart, TriangleAlert, Users, X, type LucideIcon,
} from 'lucide-react'
import { cn } from '@/lib/ui/cn'
import styles from './Icon.module.css'

const ICONS = {
  home: House,
  universe: TextAlignStart,
  data: Database,
  operations: Activity,
  models: Box,
  customers: Users,
  access: ShieldCheck,
  search: Search,
  sidebar: PanelLeft,
  menu: Menu,
  more: Ellipsis,
  close: X,
  'chevron-down': ChevronDown,
  'chevron-left': ChevronLeft,
  'chevron-right': ChevronRight,
  'arrow-up': ArrowUp,
  'arrow-down': ArrowDown,
  external: ExternalLink,
  theme: Contrast,
  copy: Copy,
  check: Check,
  plus: Plus,
  minus: Minus,
  inbox: Inbox,
  lock: Lock,
  warning: TriangleAlert,
  wait: Hourglass,
} satisfies Record<string, LucideIcon>

/** Drawings that already leave room in their own box. */
const SMALL = new Set<string>(['close', 'check', 'arrow-up', 'arrow-down', 'plus'])

export type IconName = keyof typeof ICONS

type IconProps = { name: IconName; /** Side in pixels. */ size?: 12 | 13 | 14 | 16 | 19; className?: string }

/**
 * An interface icon, always decorative: the text or the control beside it has the name.
 * States use StatusMark, never one of these.
 */
export default function Icon({ name, size = 16, className }: IconProps) {
  const Glyph = ICONS[name]
  // Room around each drawing, so it weighs as much as the 13 px text. The line stays 1.5 px.
  const room = SMALL.has(name) ? 0 : 2
  const box = 24 + room * 2
  return (
    <Glyph
      className={cn(styles.icon, className)} data-icon={name} size={size} viewBox={`${-room} ${-room} ${box} ${box}`}
      strokeWidth={(1.5 * box) / size} aria-hidden="true" focusable="false"
    />
  )
}
