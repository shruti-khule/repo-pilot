import { useState, type FormEvent } from 'react'
import { Search, SearchX } from 'lucide-react'
import { api, type RepoRecord, type SearchHit, type SearchMode } from '../lib/api'
import { InspectPanel } from './InspectPanel'
import { FallbackNotice, ModePicker, SearchError, hybridFellBack } from './SearchBits'
import { SearchHitCard } from './SearchHitCard'
import { Button, EmptyState, Input, Skeleton } from './ui'

/** Search box + results for a single repository. */
export function SearchPanel({ repo }: { repo: RepoRecord }) {
  const [q, setQ] = useState('')
  const [mode, setMode] = useState<SearchMode>('hybrid')
  const [limit, setLimit] = useState(10)
  const [state, setState] = useState<{ loading: boolean; error?: unknown; hits?: SearchHit[]; query?: string; mode?: SearchMode }>({ loading: false })
  const [inspect, setInspect] = useState<SearchHit | null>(null)

  const run = async (e?: FormEvent) => {
    e?.preventDefault()
    const query = q.trim()
    if (!query) return
    setState({ loading: true })
    try {
      const hits = await api.search(repo.id, query, { mode, limit })
      setState({ loading: false, hits, query, mode })
    } catch (error) {
      setState({ loading: false, error, query, mode })
    }
  }

  const ranMode = state.mode ?? mode
  const top = state.hits?.[0]?.score ?? 0

  return (
    <div className="space-y-4">
      <form onSubmit={run} className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-60 flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-subtle" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${repo.owner}/${repo.name}: "where are tokens verified?"`} className="h-9 pl-8" maxLength={500} aria-label="Search query" />
        </div>
        <ModePicker value={mode} onChange={setMode} />
        <select value={limit} onChange={(e) => setLimit(Number(e.target.value))} aria-label="Number of results" className="h-8 rounded-md border border-line bg-panel px-2 text-[13px] text-muted">
          {[5, 10, 20, 50].map((n) => <option key={n} value={n}>{n} results</option>)}
        </select>
        <Button type="submit" variant="primary" loading={state.loading} disabled={!q.trim()}>Search</Button>
      </form>

      {state.loading && <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-40" />)}</div>}
      {!state.loading && state.error != null && <SearchError error={state.error} mode={ranMode} />}
      {!state.loading && state.hits && (
        <>
          <div className="flex items-center justify-between text-xs text-subtle">
            <span>{state.hits.length} result{state.hits.length === 1 ? '' : 's'} for <span className="text-muted">“{state.query}”</span> · {ranMode}</span>
          </div>
          {hybridFellBack(ranMode, state.hits) && <FallbackNotice />}
          {state.hits.length === 0 ? (
            <EmptyState icon={<SearchX className="size-4" />} title="No matches">Try different words, a function or file name, or another search mode.</EmptyState>
          ) : (
            <div className="space-y-3">
              {state.hits.map((h, i) => (
                <SearchHitCard key={h.id} hit={h} rank={i + 1} topScore={top} mode={ranMode} onInspect={() => setInspect(h)} active={inspect?.id === h.id} />
              ))}
            </div>
          )}
        </>
      )}
      {!state.loading && !state.hits && state.error == null && (
        <EmptyState icon={<Search className="size-4" />} title="Search this repository">
          Ask in plain words or use identifiers. Keyword search matches code, file paths and symbol names; semantic search matches meaning.
        </EmptyState>
      )}
      {inspect && <InspectPanel repo={repo} hit={inspect} onClose={() => setInspect(null)} />}
    </div>
  )
}
