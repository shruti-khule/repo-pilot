import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { ArrowLeft, Code2, Compass, ExternalLink, FileCode, GitBranch, GitCommitHorizontal, GitCompare, LayoutGrid, Network, RefreshCw, Search, Sparkles, Star } from 'lucide-react'
import { CodeMapTab } from '../components/CodeMapTab'
import { CompareTab } from '../components/CompareTab'
import { TourTab } from '../components/TourTab'
import { FileTree } from '../components/FileTree'
import { FileViewer } from '../components/FileViewer'
import { LanguageBar } from '../components/LanguageBar'
import { RepoAvatar } from '../components/RepoAvatar'
import { SearchPanel } from '../components/SearchPanel'
import { Badge, Button, Card, EmptyState, ErrorState, Input, Notice, Segmented, Skeleton, Spinner, StatusBadge, cx } from '../components/ui'
import { api, ApiError, type RepoRecord } from '../lib/api'
import { languageBreakdown } from '../lib/files'
import { bytes, compact, errorMessage, fullDate, num, shortSha, timeAgo } from '../lib/format'
import { useIngest } from '../lib/ingest'
import { useAsync, useInterval } from '../lib/useAsync'

type Tab = 'code' | 'search' | 'tour' | 'map' | 'compare' | 'overview'

export function RepoDetail() {
  const id = Number(useParams().id)
  const [params, setParams] = useSearchParams()
  const tab = (params.get('tab') as Tab) || 'code'
  const { version } = useIngest()

  const repo = useAsync((signal) => api.getRepo(id, signal), [id])
  const { reload } = repo
  useEffect(() => { if (version) reload(true) }, [version, reload])
  useInterval(() => reload(true), 3000, repo.data?.status === 'ingesting')

  const setTab = (t: Tab) => setParams((p) => { const n = new URLSearchParams(p); n.set('tab', t); return n }, { replace: true })

  if (repo.loading) {
    return <div className="mx-auto max-w-6xl space-y-4 px-5 py-8 md:px-8"><Skeleton className="h-10 w-80" /><Skeleton className="h-96" /></div>
  }
  if (repo.error != null || !repo.data) {
    const notFound = repo.error instanceof ApiError && repo.error.status === 404
    return (
      <div className="mx-auto max-w-6xl px-5 py-8 md:px-8">
        <BackLink />
        {notFound ? <EmptyState title="Repository not found">No indexed repository has id {id}.</EmptyState> : <ErrorState error={repo.error} onRetry={() => repo.reload()} />}
      </div>
    )
  }

  const r = repo.data
  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-line px-5 pt-5 md:px-8">
        <BackLink />
        <RepoHeader repo={r} onChanged={() => repo.reload(true)} />
        <div className="mt-4 flex gap-1">
          {([
            ['code', 'Code', Code2],
            ['search', 'Search', Search],
            ['tour', 'Tour', Compass],
            ['map', 'Map', Network],
            ['compare', 'Compare', GitCompare],
            ['overview', 'Overview', LayoutGrid],
          ] as const).map(([t, label, Icon]) => (
            <button key={t} onClick={() => setTab(t)} aria-current={tab === t} className={cx('-mb-px inline-flex items-center gap-1.5 border-b-2 px-3 pb-2.5 text-[13px] transition-colors', tab === t ? 'border-accent text-fg' : 'border-transparent text-muted hover:text-fg')}>
              <Icon className="size-3.5" />{label}
            </button>
          ))}
        </div>
      </div>

      <div className="min-h-0 flex-1">
        {r.status !== 'ready' ? (
          <div className="mx-auto max-w-3xl p-8">
            {r.status === 'ingesting'
              ? <EmptyState icon={<Spinner />} title="Indexing in progress">Downloading, chunking and indexing this commit. This page updates on its own.</EmptyState>
              : <EmptyState title="Indexing failed">{r.error ?? 'Unknown error'}</EmptyState>}
          </div>
        ) : tab === 'code' ? (
          <CodeTab repo={r} />
        ) : tab === 'search' ? (
          <div className="h-full overflow-y-auto"><div className="mx-auto max-w-5xl px-5 py-6 md:px-8"><SearchPanel repo={r} /></div></div>
        ) : tab === 'tour' ? (
          <div className="h-full overflow-y-auto"><TourTab key={r.id} repo={r} /></div>
        ) : tab === 'compare' ? (
          <div className="h-full overflow-y-auto"><CompareTab key={r.id} repo={r} /></div>
        ) : tab === 'map' ? (
          <div className="h-full overflow-y-auto"><CodeMapTab repo={r} /></div>
        ) : (
          <div className="h-full overflow-y-auto"><OverviewTab repo={r} /></div>
        )}
      </div>
    </div>
  )
}

function BackLink() {
  return <Link to="/repositories" className="mb-3 inline-flex items-center gap-1 text-xs text-subtle hover:text-fg"><ArrowLeft className="size-3" />Repositories</Link>
}

function RepoHeader({ repo, onChanged }: { repo: RepoRecord; onChanged: () => void }) {
  const { start } = useIngest()
  const [embed, setEmbed] = useState<{ loading: boolean; msg?: string; tone?: 'ok' | 'err' }>({ loading: false })

  const runEmbed = async () => {
    setEmbed({ loading: true })
    try {
      const res = await api.embed(repo.id)
      setEmbed({ loading: false, tone: 'ok', msg: res.embedded_chunks ? `Embedded ${num(res.embedded_chunks)} chunks. Semantic search is ready.` : 'All chunks already have embeddings.' })
      onChanged()
    } catch (e) {
      setEmbed({ loading: false, tone: 'err', msg: errorMessage(e) })
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <RepoAvatar owner={repo.owner} name={repo.name} className="size-9 text-xs" />
          <div className="min-w-0">
            <h1 className="truncate text-[18px] font-semibold tracking-tight"><span className="font-normal text-muted">{repo.owner} / </span>{repo.name}</h1>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
              <StatusBadge status={repo.status} />
              <span className="inline-flex items-center gap-1 font-mono"><GitBranch className="size-3" />{repo.ref}</span>
              <span className="inline-flex items-center gap-1 font-mono" title={repo.sha}><GitCommitHorizontal className="size-3" />{shortSha(repo.sha)}</span>
              {repo.status === 'ready' && <span className="inline-flex items-center gap-1"><FileCode className="size-3" />{num(repo.file_count)} files</span>}
              <span title={fullDate(repo.updated_at)}>Indexed {timeAgo(repo.updated_at)}</span>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {repo.status === 'ready' && <Button icon={<Sparkles className="size-3.5" />} loading={embed.loading} onClick={runEmbed} title="Embed chunks that have no vector yet (POST /embed)">Generate embeddings</Button>}
          {repo.status !== 'ingesting' && <Button icon={<RefreshCw className="size-3.5" />} onClick={() => start(repo.url, repo.ref)} title={`Index ${repo.ref} again; a new commit becomes a new entry`}>Re-index</Button>}
          <a href={repo.url} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center gap-1.5 rounded-md border border-line bg-elevated px-3 text-[13px] hover:bg-hover"><ExternalLink className="size-3.5" />GitHub</a>
        </div>
      </div>
      {embed.msg && <Notice tone={embed.tone === 'ok' ? 'accent' : 'amber'} className="mt-3">{embed.msg}</Notice>}
    </div>
  )
}

function CodeTab({ repo }: { repo: RepoRecord }) {
  const [params, setParams] = useSearchParams()
  const path = params.get('path')
  const line = Number(params.get('line')) || undefined
  const [filter, setFilter] = useState('')
  const [lang, setLang] = useState('')
  const files = useAsync((signal) => api.listFiles(repo.id, undefined, signal), [repo.id])

  const languages = useMemo(() => languageBreakdown(files.data ?? []).map((l) => l.language), [files.data])
  const shown = useMemo(() => (files.data ?? []).filter((f) => !lang || (f.language ?? 'Other') === lang), [files.data, lang])
  const selected = files.data?.find((f) => f.path === path) ?? null

  const select = useCallback((p: string, l?: number) => setParams((q) => {
    const n = new URLSearchParams(q)
    n.set('tab', 'code'); n.set('path', p)
    if (l) n.set('line', String(l)); else n.delete('line')
    return n
  }, { replace: true }), [setParams])

  // Open a sensible first file: the README if there is one.
  useEffect(() => {
    if (path || !files.data?.length) return
    const readme = files.data.find((f) => /^readme(\.|$)/i.test(f.path)) ?? files.data[0]
    select(readme.path)
  }, [files.data, path, select])

  return (
    <div className="flex h-full min-h-[480px]">
      <div className="flex w-72 shrink-0 flex-col border-r border-line max-md:hidden">
        <div className="space-y-2 border-b border-line p-2">
          <Input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Go to file…" className="h-7 text-xs" aria-label="Filter files" />
          {languages.length > 1 && (
            <select value={lang} onChange={(e) => setLang(e.target.value)} aria-label="Filter by language" className="h-7 w-full rounded-md border border-line bg-panel px-2 text-xs text-muted">
              <option value="">All languages</option>
              {languages.map((l) => <option key={l} value={l}>{l}</option>)}
            </select>
          )}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-1.5">
          {files.loading ? <div className="space-y-1.5 p-1">{Array.from({ length: 10 }, (_, i) => <Skeleton key={i} className="h-5" />)}</div>
            : files.error != null ? <ErrorState compact error={files.error} onRetry={() => files.reload()} />
            : <FileTree key={repo.id} files={shown} selected={path} onSelect={(p) => select(p)} filter={filter} />}
        </div>
        <div className="border-t border-line px-3 py-1.5 text-[11px] text-subtle">{num(shown.length)} files</div>
      </div>
      <div className="min-w-0 flex-1">
        <div className="border-b border-line p-2 md:hidden">
          <select value={path ?? ''} onChange={(e) => select(e.target.value)} aria-label="File" className="h-8 w-full rounded-md border border-line bg-panel px-2 text-xs">
            {(files.data ?? []).map((f) => <option key={f.path} value={f.path}>{f.path}</option>)}
          </select>
        </div>
        {selected ? <FileViewer key={selected.path} repo={repo} file={selected} line={line} onLine={(l) => select(selected.path, l)} />
          : path && files.data ? <EmptyState title="File not in this index">{path}</EmptyState>
          : <div className="grid h-full place-items-center"><Spinner /></div>}
      </div>
    </div>
  )
}

function OverviewTab({ repo }: { repo: RepoRecord }) {
  const files = useAsync((signal) => api.listFiles(repo.id, undefined, signal), [repo.id])
  const gh = useAsync((signal) => api.repoSummary(repo.url, signal), [repo.url])
  const [sort, setSort] = useState<'lines' | 'size'>('lines')

  const langs = useMemo(() => languageBreakdown(files.data ?? []), [files.data])
  const lines = files.data?.reduce((s, f) => s + f.line_count, 0) ?? 0
  const size = files.data?.reduce((s, f) => s + f.size_bytes, 0) ?? 0
  const largest = useMemo(() => [...(files.data ?? [])].sort((a, b) => (sort === 'lines' ? b.line_count - a.line_count : b.size_bytes - a.size_bytes)).slice(0, 10), [files.data, sort])
  const dirs = useMemo(() => {
    const m = new Map<string, number>()
    for (const f of files.data ?? []) { const d = f.path.includes('/') ? f.path.split('/')[0] + '/' : '(root)'; m.set(d, (m.get(d) ?? 0) + 1) }
    return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8)
  }, [files.data])

  return (
    <div className="mx-auto grid max-w-6xl gap-6 px-5 py-6 md:px-8 lg:grid-cols-3">
      <div className="space-y-6 lg:col-span-2">
        <Card className="p-4">
          <h2 className="mb-3 text-[13px] font-medium">Index</h2>
          <dl className="grid grid-cols-2 gap-4 text-[13px] sm:grid-cols-4">
            <div><dt className="text-xs text-subtle">Files</dt><dd className="mt-0.5 tabular-nums">{num(repo.file_count)}</dd></div>
            <div><dt className="text-xs text-subtle">Lines</dt><dd className="mt-0.5 tabular-nums">{files.data ? num(lines) : '…'}</dd></div>
            <div><dt className="text-xs text-subtle">Size</dt><dd className="mt-0.5 tabular-nums">{files.data ? bytes(size) : '…'}</dd></div>
            <div><dt className="text-xs text-subtle">First indexed</dt><dd className="mt-0.5" title={fullDate(repo.created_at)}>{timeAgo(repo.created_at)}</dd></div>
          </dl>
          <div className="mt-4 rounded-md border border-line bg-elevated/40 p-3 font-mono text-xs text-muted">
            <div>ref <span className="text-fg">{repo.ref}</span></div>
            <div className="mt-1 break-all">sha <span className="text-fg">{repo.sha}</span></div>
          </div>
        </Card>

        <Card>
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <h2 className="text-[13px] font-medium">Largest files</h2>
            <Segmented size="sm" value={sort} onChange={setSort} options={[{ value: 'lines', label: 'Lines' }, { value: 'size', label: 'Size' }]} />
          </div>
          {files.loading ? <div className="p-4"><Skeleton className="h-40" /></div> : files.error != null ? <div className="p-4"><ErrorState compact error={files.error} /></div> : (
            <ul className="divide-y divide-line">
              {largest.map((f) => (
                <li key={f.path}>
                  <Link to={`/repositories/${repo.id}?tab=code&path=${encodeURIComponent(f.path)}`} className="flex items-center gap-3 px-4 py-2 text-[13px] hover:bg-hover/50">
                    <span className="min-w-0 flex-1 truncate font-mono text-xs">{f.path}</span>
                    {f.language && <Badge>{f.language}</Badge>}
                    <span className="w-24 text-right text-xs tabular-nums text-muted">{sort === 'lines' ? `${num(f.line_count)} lines` : bytes(f.size_bytes)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="space-y-6">
        <Card className="p-4">
          <h2 className="mb-3 text-[13px] font-medium">Languages <span className="font-normal text-subtle">by lines indexed</span></h2>
          {files.data ? <LanguageBar items={langs} /> : <Skeleton className="h-16" />}
        </Card>
        <Card className="p-4">
          <h2 className="mb-3 text-[13px] font-medium">Top-level folders</h2>
          <ul className="space-y-1.5 text-xs">
            {dirs.map(([d, n]) => <li key={d} className="flex justify-between"><span className="font-mono text-muted">{d}</span><span className="tabular-nums text-subtle">{num(n)} files</span></li>)}
          </ul>
        </Card>
        <Card className="p-4">
          <h2 className="mb-1 text-[13px] font-medium">On GitHub</h2>
          <p className="mb-3 text-[11px] text-subtle">Live from GitHub, not from the index.</p>
          {gh.loading ? <Skeleton className="h-20" /> : gh.error != null ? <p className="text-xs text-muted">Unavailable: {errorMessage(gh.error)}</p> : gh.data && (
            <div className="space-y-3 text-[13px]">
              {gh.data.description && <p className="text-muted">{gh.data.description}</p>}
              <div className="flex flex-wrap gap-3 text-xs text-muted">
                <span className="inline-flex items-center gap-1"><Star className="size-3" />{compact(gh.data.stars)}</span>
                <span>{compact(gh.data.forks)} forks</span>
                <span>{compact(gh.data.open_issues)} open issues</span>
                {gh.data.license && <span>{gh.data.license}</span>}
              </div>
              <div className="text-xs text-subtle">Default branch <span className="font-mono text-muted">{gh.data.default_branch}</span> · pushed {timeAgo(gh.data.last_pushed_at)}</div>
              {gh.data.latest_releases.length > 0 && <div className="flex flex-wrap gap-1">{gh.data.latest_releases.map((t) => <Badge key={t}>{t}</Badge>)}</div>}
              {gh.data.top_contributors.length > 0 && <div className="text-xs text-subtle">Top contributors: <span className="text-muted">{gh.data.top_contributors.slice(0, 6).join(', ')}</span></div>}
            </div>
          )}
        </Card>
      </div>
    </div>
  )
}
