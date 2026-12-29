import { useState } from 'react'
import { Link } from 'react-router'
import { AlertTriangle, CircleCheck, Compass, Cpu, Network, RefreshCw } from 'lucide-react'
import { api, type RepoRecord, type SearchHit } from '../lib/api'
import { fullDate, timeAgo } from '../lib/format'
import { useAsync } from '../lib/useAsync'
import { makeCite } from './CiteChips'
import { InspectPanel } from './InspectPanel'
import { Markdown } from './Markdown'
import { Badge, Button, Card, EmptyState, ErrorState, Spinner } from './ui'

/** Repo page "Tour" tab: an onboarding path (entry points, then core files), each stop explained with checked citations. */
export function TourTab({ repo }: { repo: RepoRecord }) {
  const [refresh, setRefresh] = useState(0)
  const tour = useAsync((signal) => api.tour(repo.id, { refresh: refresh > 0 }, signal), [repo.id, refresh])
  const [inspect, setInspect] = useState<SearchHit | null>(null)

  if (tour.loading) {
    return <div className="mx-auto max-w-3xl p-8"><EmptyState icon={<Spinner />} title="Planning the tour">Ordering files from the code map and asking the LLM to explain each stop. This takes one request and is saved afterwards.</EmptyState></div>
  }
  if (tour.error != null || !tour.data) return <div className="mx-auto max-w-3xl p-8"><ErrorState error={tour.error} onRetry={() => tour.reload()} /></div>

  const t = tour.data
  const cite = makeCite(t.sources, setInspect)
  return (
    <div className="mx-auto max-w-3xl px-5 py-6 md:px-8">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <h2 className="inline-flex items-center gap-1.5 text-[15px] font-semibold"><Compass className="size-4" />Guided tour</h2>
        <span className="text-xs text-subtle">{t.stops.length} stops · read them in order</span>
        <div className="ml-auto flex items-center gap-2">
          {t.grounded
            ? <Badge tone="green" title="Every stop cites the code, and every citation points at a snippet the model was given"><CircleCheck className="size-3" />Grounded</Badge>
            : <Badge tone="amber" title={t.invalid_citations.length ? `Unknown citations: ${t.invalid_citations.join(', ')}` : 'Some stops have no citations'}><AlertTriangle className="size-3" />Check citations</Badge>}
          <span className="text-[11px] text-subtle" title={fullDate(t.created_at)}>written {timeAgo(t.created_at)}</span>
          <Button size="sm" icon={<RefreshCw className="size-3" />} onClick={() => setRefresh((n) => n + 1)} title="Write a new tour (one LLM call)">Regenerate</Button>
        </div>
      </div>

      {t.intro && <Card className="mb-6 px-4 py-3.5"><Markdown text={t.intro} cite={cite} /></Card>}

      <ol className="relative space-y-5 border-l border-line pl-6">
        {t.stops.map((s) => (
          <li key={s.number} className="relative">
            <span className="absolute -left-[37px] top-0.5 grid size-6 place-items-center rounded-full border border-line bg-panel font-mono text-[11px] text-accent">{s.number}</span>
            <div className="mb-1.5 flex flex-wrap items-center gap-2">
              <Link to={`/repositories/${repo.id}?tab=code&path=${encodeURIComponent(s.path)}`} className="font-mono text-[13px] hover:text-accent">{s.path}</Link>
              <Badge tone={s.reason.startsWith('Entry') ? 'accent' : 'neutral'}>{s.reason}</Badge>
              <Link to={`/repositories/${repo.id}?tab=map&file=${encodeURIComponent(s.path)}`} className="ml-auto inline-flex items-center gap-1 text-[11px] text-subtle hover:text-accent" title="See what it imports and what imports it"><Network className="size-3" />Map</Link>
            </div>
            <Card className="px-4 py-3">
              {s.explanation ? <Markdown text={s.explanation} cite={cite} /> : <p className="text-xs text-subtle">The model didn't write anything for this stop.</p>}
            </Card>
          </li>
        ))}
      </ol>

      <p className="mt-6 inline-flex items-center gap-1 font-mono text-[10.5px] text-subtle"><Cpu className="size-3" />{t.model}</p>
      {inspect && <InspectPanel repo={repo} hit={inspect} onClose={() => setInspect(null)} />}
    </div>
  )
}
