import type { ReactNode } from 'react'
import { Card, Skeleton } from './ui'

export function Stat({ label, value, sub, icon, loading }: { label: string; value: ReactNode; sub?: ReactNode; icon?: ReactNode; loading?: boolean }) {
  return (
    <Card className="p-4">
      <div className="flex items-center justify-between text-xs text-muted">
        <span>{label}</span>
        <span className="text-subtle">{icon}</span>
      </div>
      <div className="mt-2 text-[22px] font-semibold tracking-tight tabular-nums">{loading ? <Skeleton className="h-7 w-16" /> : value}</div>
      {sub && <div className="mt-1 text-xs text-subtle">{sub}</div>}
    </Card>
  )
}
