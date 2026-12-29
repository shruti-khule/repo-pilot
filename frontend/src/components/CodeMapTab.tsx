import { useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router'
import { ArrowDownToLine, ArrowRight, ArrowUpFromLine, FlaskConical, Network, Package, PlayCircle, Zap } from 'lucide-react'
import { api, type ImportRef, type RepoRecord } from '../lib/api'
import { errorMessage, num } from '../lib/format'
import { useAsync } from '../lib/useAsync'
import { Badge, Button, Card, EmptyState, ErrorState, Input, Notice, Skeleton, cx } from './ui'

/** Repo page "Map" tab: the Python import graph, one file's links, and the impact of changing a symbol. */
export function CodeMapTab({ repo }: { repo: RepoRecord }) {
  const [params, setParams] = useSearchParams()
  const selected = params.get('file')
  const [filter, setFilter] = useState('')
  const map = useAsync((signal) => api.codeMap(repo.id, signal), [repo.id])

  const select = (path: string) => setParams((q) => { const n = new URLSearchParams(q); n.set('tab', 'map'); n.set('file', path); n.delete('symbol'); return n }, { replace: true })

  // Most-imported first: that's the order a newcomer should care about.
  const files = useMemo(() => [...(map.data?.files ?? [])]
    .filter((f) => !filter || f.path.toLowerCase().includes(filter.toLowerCase()))
    .sort((a, b) => b.imported_by - a.imported_by || a.path.localeCompare(b.path)), [map.data, filter])

  if (map.loading) return <div className="mx-auto max-w-6xl space-y-4 px-5 py-6 md:px-8"><Skeleton className="h-24" /><Skeleton className="h-96" /></div>
  if (map.error != null || !map.data) return <div className="mx-auto max-w-6xl px-5 py-6 md:px-8"><ErrorState error={map.error} onRetry={() => map.reload()} /></div>
  if (map.data.files.length === 0) {
    return <div className="mx-auto max-w-3xl p-8"><EmptyState icon={<Network className="size-5" />} title="No Python files">The code map reads Python imports. Other languages aren't supported yet.</EmptyState></div>
  }

  const m = map.data
  const maxIn = Math.max(1, ...m.core.map((c) => c.imported_by))
  const external = Object.entries(m.external)

  return (
    <div className="mx-auto grid max-w-6xl gap-6 px-5 py-6 md:px-8 lg:grid-cols-3">
      <div className="space-y-6">
        <Card className="p-4">
          <SectionTitle icon={<PlayCircle className="size-3.5" />} hint="Nothing imports them, and they look runnable">Entry points</SectionTitle>
          {m.entry_points.length ? (
            <ul className="space-y-1">{m.entry_points.map((p) => <li key={p}><FileButton path={p} onClick={select} active={p === selected} /></li>)}</ul>
          ) : m.public_api ? (
            <div className="space-y-1">
              <p className="text-[11px] text-subtle">No runnable script, so this looks like a library. Its public API:</p>
              <FileButton path={m.public_api} onClick={select} active={m.public_api === selected} />
            </div>
          ) : <p className="text-xs text-subtle">None found.</p>}
        </Card>

        <Card className="p-4">
          <SectionTitle icon={<Network className="size-3.5" />} hint="Imported by the most files">Core files</SectionTitle>
          <ul className="space-y-1.5">
            {m.core.map((c) => (
              <li key={c.path}>
                <button onClick={() => select(c.path)} className={cx('group block w-full rounded px-1.5 py-1 text-left hover:bg-hover/60', c.path === selected && 'bg-hover')}>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="truncate font-mono text-xs">{c.path}</span>
                    <span className="shrink-0 text-[11px] tabular-nums text-subtle">{c.imported_by}</span>
                  </div>
                  <div className="mt-1 h-1 rounded bg-elevated"><div className="h-1 rounded bg-accent/60" style={{ width: `${(c.imported_by / maxIn) * 100}%` }} /></div>
                </button>
              </li>
            ))}
          </ul>
        </Card>

        <Card className="p-4">
          <SectionTitle icon={<Package className="size-3.5" />} hint="Number of files that import each">External packages</SectionTitle>
          <div className="flex flex-wrap gap-1">
            {external.slice(0, 30).map(([pkg, n]) => <Badge key={pkg} title={`${n} files`}>{pkg} <span className="text-subtle">{n}</span></Badge>)}
          </div>
        </Card>
      </div>

      <div className="space-y-6 lg:col-span-2">
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
            <h2 className="text-[13px] font-medium">Python files <span className="font-normal text-subtle">{num(m.files.length)} files · {num(m.edges.length)} import links</span></h2>
            <Input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter files…" className="h-7 w-56 text-xs" aria-label="Filter files" />
          </div>
          <ul className="max-h-64 divide-y divide-line overflow-y-auto">
            {files.map((f) => (
              <li key={f.path}>
                <button onClick={() => select(f.path)} className={cx('flex w-full items-center gap-3 px-4 py-1.5 text-left hover:bg-hover/50', f.path === selected && 'bg-hover')}>
                  <span className="min-w-0 flex-1 truncate font-mono text-xs">{f.path}</span>
                  <span className="w-28 text-right text-[11px] tabular-nums text-subtle" title="Repo files it imports / repo files that import it">uses {f.imports} · used by {f.imported_by}</span>
                </button>
              </li>
            ))}
          </ul>
        </Card>

        {selected ? <FileDetail key={selected} repo={repo} path={selected} onSelect={select} />
          : <EmptyState icon={<Network className="size-5" />} title="Pick a file">See what it imports, what imports it, and what would break if you changed one of its functions.</EmptyState>}
      </div>
    </div>
  )
}

function FileDetail({ repo, path, onSelect }: { repo: RepoRecord; path: string; onSelect: (p: string) => void }) {
  const fm = useAsync((signal) => api.fileMap(repo.id, path, signal), [repo.id, path])

  return (
    <div className="space-y-6">
      <Card>
        <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
          <h2 className="truncate font-mono text-[13px]">{path}</h2>
          <Link to={codeLink(repo, path)} className="shrink-0 text-xs text-accent hover:underline">Open code</Link>
        </div>
        {fm.loading ? <div className="p-4"><Skeleton className="h-24" /></div>
          : fm.error != null || !fm.data ? <div className="p-4"><ErrorState compact error={fm.error} onRetry={() => fm.reload()} /></div>
          : (
            <div className="grid gap-px bg-line sm:grid-cols-2">
              <div className="bg-panel p-4">
                <SectionTitle icon={<ArrowUpFromLine className="size-3.5" />}>Imports</SectionTitle>
                <RefList repo={repo} refs={fm.data.imports} lineIn={path} onSelect={onSelect} empty="No other repo files." />
                {fm.data.external.length > 0 && <div className="mt-3 flex flex-wrap gap-1">{fm.data.external.map((e) => <Badge key={e}>{e}</Badge>)}</div>}
              </div>
              <div className="bg-panel p-4">
                <SectionTitle icon={<ArrowDownToLine className="size-3.5" />}>Imported by</SectionTitle>
                <RefList repo={repo} refs={fm.data.imported_by} onSelect={onSelect} empty="Nothing in the repo imports it." />
              </div>
            </div>
          )}
      </Card>
      <ImpactCard repo={repo} path={path} />
    </div>
  )
}

/** Import lines. For "Imports", the line is in this file; for "Imported by", it's in the other file. */
function RefList({ repo, refs, lineIn, onSelect, empty }: { repo: RepoRecord; refs: ImportRef[]; lineIn?: string; onSelect: (p: string) => void; empty: string }) {
  if (!refs.length) return <p className="text-xs text-subtle">{empty}</p>
  return (
    <ul className="space-y-1.5">
      {refs.map((r, i) => (
        <li key={`${r.path}-${r.line}-${i}`} className="text-xs">
          <div className="flex items-baseline gap-2">
            {r.path ? <FileButton path={r.path} onClick={onSelect} /> : <span className="font-mono">{r.module}</span>}
            <Link to={codeLink(repo, lineIn ?? r.path ?? '', r.line)} className="shrink-0 font-mono text-[11px] text-subtle hover:text-accent" title="Open the import line">:{r.line}</Link>
          </div>
          {r.names.length > 0 && <div className="mt-0.5 truncate pl-1.5 font-mono text-[11px] text-muted">{r.names.join(', ')}</div>}
        </li>
      ))}
    </ul>
  )
}

function ImpactCard({ repo, path }: { repo: RepoRecord; path: string }) {
  // The analyzed symbol lives in the URL (?symbol=), so an impact report can be shared as a link.
  const [params, setParams] = useSearchParams()
  const active = params.get('symbol') ?? ''
  const [symbol, setSymbol] = useState(active)
  const report = useAsync((signal) => (active ? api.impact(repo.id, path, active, undefined, signal) : Promise.resolve(undefined)), [repo.id, path, active])
  const state = { loading: !!active && report.loading, error: active ? report.error : undefined, data: active ? report.data : undefined }
  // Suggest the functions and classes the chunker found in this file.
  const chunks = useAsync((signal) => api.listChunks(repo.id, { path, limit: 1000 }, signal), [repo.id, path])
  const symbols = useMemo(() => [...new Set((chunks.data ?? []).map((c) => c.symbol).filter((s): s is string => !!s))], [chunks.data])

  const run = (e: FormEvent) => {
    e.preventDefault()
    const s = symbol.trim()
    if (!s) return
    if (s === active) { report.reload(); return }
    setParams((q) => { const n = new URLSearchParams(q); n.set('symbol', s); return n }, { replace: true })
  }

  const d = state.data
  return (
    <Card className="p-4">
      <SectionTitle icon={<Zap className="size-3.5" />} hint="What could break if this changes">Impact</SectionTitle>
      <form onSubmit={run} className="flex gap-2">
        <Input value={symbol} onChange={(e) => setSymbol(e.target.value)} list="map-symbols" placeholder="Function or class, e.g. parse_repo_url" className="h-8 flex-1 font-mono text-xs" aria-label="Symbol" />
        <datalist id="map-symbols">{symbols.map((s) => <option key={s} value={s} />)}</datalist>
        <Button type="submit" variant="primary" loading={state.loading} disabled={!symbol.trim()}>Analyze</Button>
      </form>
      {symbols.length > 0 && !d && (
        <div className="mt-2 flex flex-wrap gap-1">
          {symbols.slice(0, 12).map((s) => <button key={s} type="button" onClick={() => setSymbol(s)} className="rounded border border-line px-1.5 py-0.5 font-mono text-[11px] text-muted hover:bg-hover hover:text-fg">{s}</button>)}
        </div>
      )}

      {state.error != null && <Notice tone="amber" className="mt-3">{errorMessage(state.error)}</Notice>}
      {d && (
        <div className="mt-4 space-y-4 text-xs">
          <p className="text-muted">
            <span className="font-mono text-fg">{d.symbol}</span> is defined at <Link to={codeLink(repo, d.path, d.defined_at)} className="font-mono text-accent hover:underline">{d.path}:{d.defined_at}</Link>.{' '}
            {d.direct.length} {d.direct.length === 1 ? 'file uses' : 'files use'} it directly, {d.indirect.length} more depend on those, and {d.tests.length} {d.tests.length === 1 ? 'is a test' : 'are tests'}.
          </p>
          {d.note && <Notice>{d.note}</Notice>}

          <div>
            <h3 className="mb-1.5 font-medium">Used directly</h3>
            {d.direct.length === 0 ? <p className="text-subtle">No repo file uses it. It may be public API, or used only inside its own file.</p> : (
              <ul className="space-y-2">
                {d.direct.map((u) => (
                  <li key={u.path} className="rounded-md border border-line">
                    <div className="flex items-center gap-2 border-b border-line px-2.5 py-1.5">
                      <Link to={codeLink(repo, u.path, u.usages[0]?.line)} className="min-w-0 flex-1 truncate font-mono hover:text-accent">{u.path}</Link>
                      {u.is_test && <Badge tone="green"><FlaskConical className="size-3" />test</Badge>}
                    </div>
                    <ul className="divide-y divide-line">
                      {u.usages.map((x) => (
                        <li key={x.line}>
                          <Link to={codeLink(repo, u.path, x.line)} className="flex gap-3 px-2.5 py-1 font-mono text-[11px] hover:bg-hover/50">
                            <span className="w-10 shrink-0 text-right text-subtle">{x.line}</span>
                            <span className="truncate text-muted">{x.code}</span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {d.indirect.length > 0 && (
            <div>
              <h3 className="mb-1.5 font-medium">Depends on those files</h3>
              <ul className="space-y-1">
                {d.indirect.map((i) => (
                  <li key={i.path} className="flex flex-wrap items-center gap-1 font-mono text-[11px] text-muted">
                    {i.via.map((p, k) => (
                      <span key={p} className="inline-flex items-center gap-1">
                        {k > 0 && <ArrowRight className="size-3 text-subtle" />}
                        <Link to={codeLink(repo, p)} className={cx('hover:text-accent', k === i.via.length - 1 && 'text-fg')}>{p}</Link>
                      </span>
                    ))}
                    {i.is_test && <Badge tone="green">test</Badge>}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </Card>
  )
}

function SectionTitle({ icon, hint, children }: { icon?: ReactNode; hint?: string; children: ReactNode }) {
  return (
    <div className="mb-2.5">
      <h2 className="inline-flex items-center gap-1.5 text-[13px] font-medium">{icon}{children}</h2>
      {hint && <p className="mt-0.5 text-[11px] text-subtle">{hint}</p>}
    </div>
  )
}

function FileButton({ path, onClick, active }: { path: string; onClick: (p: string) => void; active?: boolean }) {
  return <button onClick={() => onClick(path)} className={cx('truncate text-left font-mono text-xs hover:text-accent', active && 'text-accent')}>{path}</button>
}

const codeLink = (repo: RepoRecord, path: string, line?: number) =>
  `/repositories/${repo.id}?tab=code&path=${encodeURIComponent(path)}${line ? `&line=${line}` : ''}`
