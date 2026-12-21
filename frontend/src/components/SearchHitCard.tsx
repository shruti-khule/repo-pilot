import { ChevronRight, Hash } from 'lucide-react'
import type { SearchHit, SearchMode } from '../lib/api'
import { languageFromPath } from '../lib/highlight'
import { CodeView } from './CodeView'
import { Badge, cx } from './ui'

const PREVIEW_LINES = 14

/** Score scales differ per mode (BM25, cosine, reciprocal-rank fusion): show the raw value and a bar relative to the best hit. */
export function scoreLabel(mode: SearchMode, score: number) {
  if (mode === 'semantic') return score.toFixed(3)
  if (mode === 'hybrid' && score < 1) return score.toFixed(4)
  return score.toFixed(2)
}

export const scoreHelp: Record<SearchMode, string> = {
  keyword: 'BM25 relevance (higher is better)',
  semantic: 'Cosine similarity to the query (0–1)',
  hybrid: 'Reciprocal-rank fusion of keyword and semantic ranks',
}

export function SearchHitCard({ hit, rank, topScore, mode, onInspect, active }: {
  hit: SearchHit; rank: number; topScore: number; mode: SearchMode; onInspect: () => void; active?: boolean
}) {
  const lines = hit.content.split('\n')
  const shown = lines.slice(0, PREVIEW_LINES)
  const rel = topScore > 0 ? Math.max(0.04, Math.min(1, hit.score / topScore)) : 0
  const dir = hit.path.includes('/') ? hit.path.slice(0, hit.path.lastIndexOf('/') + 1) : ''
  const base = hit.path.slice(dir.length)

  return (
    <div className={cx('animate-in overflow-hidden rounded-lg border bg-panel transition-colors', active ? 'border-accent/60' : 'border-line hover:border-line-strong')}>
      <button onClick={onInspect} className="flex w-full items-center gap-3 border-b border-line px-3 py-2 text-left hover:bg-hover/50">
        <span className="w-5 shrink-0 text-right font-mono text-[11px] text-subtle">{rank}</span>
        <div className="min-w-0 flex-1">
          <div className="truncate font-mono text-[12.5px]">
            <span className="text-subtle">{dir}</span><span className="text-fg">{base}</span>
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
            <span className="inline-flex items-center gap-0.5"><Hash className="size-3" />L{hit.start_line}–{hit.end_line}</span>
            {hit.symbol && <Badge tone="accent">{hit.symbol}</Badge>}
            <span className="text-subtle">{hit.kind}</span>
            {hit.sources.map((s) => <Badge key={s} className="h-4 px-1.5 text-[10px]">{s}</Badge>)}
          </div>
        </div>
        <div className="hidden w-28 shrink-0 sm:block" title={scoreHelp[mode]}>
          <div className="flex items-baseline justify-between text-[11px]">
            <span className="text-subtle">score</span>
            <span className="font-mono tabular-nums text-muted">{scoreLabel(mode, hit.score)}</span>
          </div>
          <div className="mt-1 h-1 rounded-full bg-elevated"><div className="h-1 rounded-full bg-accent" style={{ width: `${rel * 100}%` }} /></div>
        </div>
        <ChevronRight className="size-4 shrink-0 text-subtle" />
      </button>
      <CodeView lines={shown} startLine={hit.start_line} language={languageFromPath(hit.path)} className="max-h-72" />
      {lines.length > PREVIEW_LINES && (
        <button onClick={onInspect} className="w-full border-t border-line py-1.5 text-center text-[11px] text-subtle hover:bg-hover hover:text-fg">
          {lines.length - PREVIEW_LINES} more lines · open in file
        </button>
      )}
    </div>
  )
}
