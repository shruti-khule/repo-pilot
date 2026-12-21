import { Info, Sparkles } from 'lucide-react'
import { ApiError, type SearchHit, type SearchMode } from '../lib/api'
import { errorMessage } from '../lib/format'
import { ErrorState, Notice, Segmented } from './ui'

export const MODES: { value: SearchMode; label: string; title: string }[] = [
  { value: 'hybrid', label: 'Hybrid', title: 'Keyword + semantic, fused by rank. Falls back to keyword when the repo has no embeddings.' },
  { value: 'keyword', label: 'Keyword', title: 'Full-text BM25 over code, paths and symbol names. Always available.' },
  { value: 'semantic', label: 'Semantic', title: 'Vector similarity with Voyage embeddings. Needs VOYAGE_API_KEY and embedded chunks.' },
]

export function ModePicker({ value, onChange, size }: { value: SearchMode; onChange: (m: SearchMode) => void; size?: 'sm' | 'md' }) {
  return <Segmented label="Search mode" size={size} value={value} onChange={onChange} options={MODES} />
}

/** Hybrid quietly runs keyword-only when a repo has no vectors; every hit then comes only from "keyword". */
export function hybridFellBack(mode: SearchMode, hits: SearchHit[]) {
  return mode === 'hybrid' && hits.length > 0 && hits.every((h) => h.sources.length === 1 && h.sources[0] === 'keyword')
}

export function FallbackNotice() {
  return (
    <Notice icon={<Info className="size-3.5" />}>
      Hybrid ran as keyword-only: this repository has no embeddings yet. Configure <code className="font-mono">VOYAGE_API_KEY</code> on the backend and generate embeddings from the repository page.
    </Notice>
  )
}

/** Turns the backend's 409 for semantic search into something actionable. */
export function SearchError({ error, mode }: { error: unknown; mode: SearchMode }) {
  if (error instanceof ApiError && error.status === 409 && mode === 'semantic') {
    return (
      <Notice tone="amber" icon={<Sparkles className="size-3.5 text-amber-500" />}>
        <div className="font-medium text-fg">Semantic search isn't available for this repository</div>
        <div className="mt-0.5">{errorMessage(error)}. Keyword and hybrid search still work.</div>
      </Notice>
    )
  }
  return <ErrorState error={error} compact />
}
