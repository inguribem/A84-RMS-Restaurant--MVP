import type { ReactNode } from 'react'

interface BadgeProps {
  tone: 'success' | 'neutral'
  children: ReactNode
}

export function Badge({ tone, children }: BadgeProps) {
  return <span className={`badge badge-${tone}`}>{children}</span>
}
