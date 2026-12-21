import { langColor } from '../lib/files'
import { num } from '../lib/format'

export function LanguageBar({ items, max = 6 }: { items: { language: string; lines: number; files: number; share: number }[]; max?: number }) {
  const top = items.slice(0, max)
  const rest = items.slice(max)
  const restShare = rest.reduce((s, i) => s + i.share, 0)
  return (
    <div>
      <div className="flex h-2 overflow-hidden rounded-full bg-elevated">
        {top.map((i) => <div key={i.language} style={{ width: `${i.share * 100}%`, background: langColor(i.language) }} title={`${i.language} ${(i.share * 100).toFixed(1)}%`} />)}
        {restShare > 0 && <div style={{ width: `${restShare * 100}%` }} className="bg-line-strong" />}
      </div>
      <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
        {top.map((i) => (
          <li key={i.language} className="flex items-center gap-2">
            <span className="size-2 rounded-full" style={{ background: langColor(i.language) }} />
            <span className="text-fg">{i.language}</span>
            <span className="ml-auto tabular-nums text-subtle">{(i.share * 100).toFixed(1)}%</span>
          </li>
        ))}
        {rest.length > 0 && (
          <li className="flex items-center gap-2" title={rest.map((r) => r.language).join(', ')}>
            <span className="size-2 rounded-full bg-line-strong" />
            <span className="text-muted">{rest.length} more</span>
            <span className="ml-auto tabular-nums text-subtle">{(restShare * 100).toFixed(1)}%</span>
          </li>
        )}
      </ul>
      <div className="sr-only">{top.map((i) => `${i.language}: ${num(i.lines)} lines`).join(', ')}</div>
    </div>
  )
}
