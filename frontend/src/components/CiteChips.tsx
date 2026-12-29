import type { ReactNode } from 'react'
import type { SearchHit } from '../lib/api'
import { cx } from './ui'

/** Turns [n] markers into clickable chips that open snippet n. `tone` lets a caller colour a chip
 *  (compare uses it for old/new). A number with no snippet is shown struck through, in red. */
export function makeCite<T extends SearchHit>(sources: T[], onInspect: (hit: T) => void, tone?: (hit: T) => string) {
  return (numbers: number[], key: string): ReactNode => (
    <span key={key} className="whitespace-nowrap">
      {numbers.map((n) => {
        const hit = n >= 1 && n <= sources.length ? sources[n - 1] : undefined
        return hit ? (
          <button
            key={n}
            onClick={() => onInspect(hit)}
            title={`${hit.path}:${hit.start_line}-${hit.end_line}${hit.symbol ? ` (${hit.symbol})` : ''}`}
            className={cx('mx-px inline-flex h-[18px] min-w-[18px] -translate-y-px items-center justify-center rounded px-1 align-middle font-mono text-[10.5px] font-medium hover:brightness-125', tone?.(hit) ?? 'bg-accent-soft text-accent')}
          >
            {n}
          </button>
        ) : (
          <span key={n} title="Cites a snippet that was never sent" className="mx-px inline-flex h-[18px] min-w-[18px] -translate-y-px items-center justify-center rounded bg-red-500/10 px-1 align-middle font-mono text-[10.5px] text-red-400 line-through">{n}</span>
        )
      })}
    </span>
  )
}
