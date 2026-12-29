import { useMemo, useState, type FormEvent } from 'react'
import { AlertTriangle, ArrowLeftRight, ArrowRight, CircleCheck, Cpu, GitCompare } from 'lucide-react'
import { api, type CompareResponse, type CompareSource, type RepoRecord } from '../lib/api'
import { errorMessage, shortSha } from '../lib/format'
import { useIngest } from '../lib/ingest'
import { useAsync } from '../lib/useAsync'
import { makeCite } from './CiteChips'
import { InspectPanel } from './InspectPanel'
import { Markdown } from './Markdown'
import { Badge, Button, Card, EmptyState, ErrorState, Input, Notice, Skeleton, cx } from './ui'

const SIDE = {
  base: { label: 'old', chip: 'bg-red-500/15 text-red-300', badge: 'red' },
  head: { label: 'new', chip: 'bg-emerald-500/15 text-emerald-300', badge: 'green' },
  both: { label: 'both', chip: 'bg-elevated text-muted border border-line', badge: 'neutral' },
} as const

const STATUS_TONE = { added: 'green', removed: 'red', modified: 'amber', unchanged: 'neutral' } as const

/** Repo page "Compare" tab: ask how something changed between this snapshot and another one. */
export function CompareTab({ repo }: { repo: RepoRecord }) {
  const { start, version } = useIngest()
  const versions = useAsync((signal) => api.versions(repo.id, signal), [repo.id, version])
  const others = useMemo(() => (versions.data ?? []).filter((v) => v.id !== repo.id), [versions.data, repo.id])

  const [otherId, setOtherId] = useState<number | null>(null)
  const [thisIsNew, setThisIsNew] = useState(true)
  const [question, setQuestion] = useState('')
  const [newRef, setNewRef] = useState('')
  const [state, setState] = useState<{ loading: boolean; error?: unknown; data?: CompareResponse }>({ loading: false })
  const [inspect, setInspect] = useState<CompareSource | null>(null)

  const other = others.find((v) => v.id === otherId) ?? others[0]
  const [base, head] = other ? (thisIsNew ? [other, repo] : [repo, other]) : [undefined, undefined]
  const byId = new Map((versions.data ?? []).map((v) => [v.id, v]))

  const run = async (e: FormEvent) => {
    e.preventDefault()
    if (!base || !head || !question.trim()) return
    setState({ loading: true })
    try {
      setState({ loading: false, data: await api.compare({ base_id: base.id, head_id: head.id, question: question.trim() }) })
    } catch (err) {
      setState({ loading: false, error: err })
    }
  }

  if (versions.loading) return <div className="mx-auto max-w-4xl px-5 py-6 md:px-8"><Skeleton className="h-40" /></div>
  if (versions.error != null) return <div className="mx-auto max-w-4xl px-5 py-6 md:px-8"><ErrorState error={versions.error} onRetry={() => versions.reload()} /></div>

  const indexForm = (
    <form onSubmit={(e) => { e.preventDefault(); if (newRef.trim()) { start(repo.url, newRef.trim()); setNewRef('') } }} className="mt-3 flex gap-2">
      <Input value={newRef} onChange={(e) => setNewRef(e.target.value)} placeholder="Tag, branch or commit, e.g. v2.28.0" className="h-8 w-64 font-mono text-xs" aria-label="Ref to index" />
      <Button type="submit" disabled={!newRef.trim()}>Index this version</Button>
    </form>
  )

  if (!other) {
    return (
      <div className="mx-auto max-w-3xl p-8">
        <EmptyState icon={<GitCompare className="size-5" />} title="Index another version to compare">
          Only <span className="font-mono">{repo.ref}</span> of {repo.owner}/{repo.name} is indexed. Add an older or newer tag, then ask how something changed between them.
          <div className="flex justify-center">{indexForm}</div>
        </EmptyState>
      </div>
    )
  }

  const d = state.data
  const cite = d ? makeCite(d.sources, setInspect, (h) => SIDE[h.version].chip) : null

  return (
    <div className="mx-auto max-w-4xl space-y-5 px-5 py-6 md:px-8">
      <Card className="p-4">
        <form onSubmit={run} className="space-y-3">
          <div className="flex flex-wrap items-center gap-2 text-[13px]">
            <VersionPill label="old" repo={base!} />
            <ArrowRight className="size-3.5 text-subtle" />
            <VersionPill label="new" repo={head!} />
            <Button type="button" size="sm" variant="ghost" icon={<ArrowLeftRight className="size-3" />} onClick={() => setThisIsNew((v) => !v)}>Swap</Button>
            {others.length > 1 && (
              <select value={other.id} onChange={(e) => setOtherId(Number(e.target.value))} aria-label="Version to compare with" className="ml-auto h-7 rounded-md border border-line bg-panel px-2 font-mono text-xs text-muted">
                {others.map((v) => <option key={v.id} value={v.id}>{v.ref} · {shortSha(v.sha)}</option>)}
              </select>
            )}
          </div>
          <div className="flex gap-2">
            <Input value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="How did authentication change?" className="h-9 flex-1" aria-label="Question" />
            <Button type="submit" variant="primary" loading={state.loading} disabled={!question.trim()}>Compare</Button>
          </div>
        </form>
        <details className="mt-3 text-xs text-subtle">
          <summary className="cursor-pointer">Index another version</summary>
          {indexForm}
        </details>
      </Card>

      {state.error != null && <Notice tone="amber">{errorMessage(state.error)}</Notice>}

      {d && cite && (
        <>
          <Card>
            <div className="px-4 py-3.5"><Markdown text={d.answer} cite={cite} /></div>
            <div className="flex flex-wrap items-center gap-1.5 border-t border-line px-3 py-2">
              {d.grounded
                ? <Badge tone="green" title="Every citation points at a snippet the model was given"><CircleCheck className="size-3" />Grounded</Badge>
                : <Badge tone="red" title={d.invalid_citations.length ? `Unknown: ${d.invalid_citations.join(', ')}` : 'No citations'}><AlertTriangle className="size-3" />{d.invalid_citations.length ? 'Cites unknown snippets' : 'No citations'}</Badge>}
              {d.cites_both_versions
                ? <Badge tone="green" title="The answer cites old code and new code">Cites both versions</Badge>
                : d.citations.length > 0 && <Badge tone="amber" title="Every citation is from one version, so a claimed change isn't backed by both sides">Cites one version only</Badge>}
              <span className="ml-auto inline-flex items-center gap-1 font-mono text-[10.5px] text-subtle"><Cpu className="size-3" />{d.model}</span>
            </div>
          </Card>

          <div className="grid gap-5 md:grid-cols-2">
            <div>
              <SectionLabel>Files in the snippets</SectionLabel>
              <Card>
                <ul className="divide-y divide-line">
                  {d.changed_files.map((f) => (
                    <li key={f.path} className="flex items-center gap-2 px-3 py-1.5 text-xs">
                      <span className="min-w-0 flex-1 truncate font-mono">{f.path}</span>
                      <Badge tone={STATUS_TONE[f.status]}>{f.status}</Badge>
                    </li>
                  ))}
                </ul>
              </Card>
            </div>
            <div>
              <SectionLabel>Sources given to the model</SectionLabel>
              <Card>
                <ul className="divide-y divide-line">
                  {d.sources.map((s, i) => (
                    <li key={`${s.repo_id}-${s.id}`}>
                      <button onClick={() => setInspect(s)} className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs hover:bg-hover/60">
                        <span className={cx('grid h-[18px] min-w-[18px] place-items-center rounded font-mono text-[10.5px]', SIDE[s.version].chip)}>{i + 1}</span>
                        <span className="min-w-0 flex-1 truncate font-mono">{s.path}<span className="text-subtle">:{s.start_line}–{s.end_line}</span></span>
                        <Badge tone={SIDE[s.version].badge}>{SIDE[s.version].label}</Badge>
                      </button>
                    </li>
                  ))}
                </ul>
              </Card>
            </div>
          </div>
        </>
      )}

      {inspect && byId.get(inspect.repo_id) && <InspectPanel repo={byId.get(inspect.repo_id)!} hit={inspect} onClose={() => setInspect(null)} />}
    </div>
  )
}

function VersionPill({ label, repo }: { label: string; repo: RepoRecord }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md border border-line bg-elevated px-2 py-1">
      <span className="text-[11px] text-subtle">{label}</span>
      <span className="font-mono text-xs">{repo.ref}</span>
      <span className="font-mono text-[10.5px] text-subtle">{shortSha(repo.sha)}</span>
    </span>
  )
}

function SectionLabel({ children }: { children: string }) {
  return <div className="mb-1.5 px-1 text-[11px] font-medium uppercase tracking-wide text-subtle">{children}</div>
}
