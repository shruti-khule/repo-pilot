import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { ExternalLink, FolderGit2, Plus, RefreshCw, Search, SearchX } from 'lucide-react'
import { AddRepoDialog } from '../components/AddRepoDialog'
import { RepoAvatar } from '../components/RepoAvatar'
import { Button, Card, EmptyState, ErrorState, Input, PageHeader, Segmented, Skeleton, StatusBadge } from '../components/ui'
import type { RepoStatus } from '../lib/api'
import { fullDate, num, shortSha, timeAgo } from '../lib/format'
import { useIngest } from '../lib/ingest'
import { useRepos } from '../lib/useRepos'

type Filter = 'all' | RepoStatus

export function Repositories() {
  const repos = useRepos()
  const { start } = useIngest()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<Filter>('all')

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return (repos.data ?? []).filter(
      (r) => (filter === 'all' || r.status === filter) && (!needle || `${r.owner}/${r.name} ${r.ref} ${r.sha}`.toLowerCase().includes(needle)),
    )
  }, [repos.data, q, filter])

  const count = (s: RepoStatus) => repos.data?.filter((r) => r.status === s).length ?? 0

  return (
    <div className="mx-auto max-w-6xl px-5 py-8 md:px-8">
      <PageHeader
        title="Repositories"
        description="Every repository you've indexed, one row per commit."
        actions={
          <>
            <Button variant="ghost" icon={<RefreshCw className="size-3.5" />} onClick={() => repos.reload(true)} aria-label="Refresh" />
            <Button variant="primary" icon={<Plus className="size-3.5" />} onClick={() => setOpen(true)}>Add repository</Button>
          </>
        }
      />

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative w-full max-w-xs">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-subtle" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter by name, branch or commit" className="pl-8" aria-label="Filter repositories" />
        </div>
        <Segmented<Filter>
          size="sm"
          label="Status"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: <>All <span className="text-subtle">{repos.data?.length ?? 0}</span></> },
            { value: 'ready', label: <>Ready <span className="text-subtle">{count('ready')}</span></> },
            { value: 'ingesting', label: <>Indexing <span className="text-subtle">{count('ingesting')}</span></> },
            { value: 'failed', label: <>Failed <span className="text-subtle">{count('failed')}</span></> },
          ]}
        />
      </div>

      {repos.error != null && <div className="mb-4"><ErrorState error={repos.error} onRetry={() => repos.reload()} /></div>}

      <Card className="overflow-hidden">
        <div className="hidden grid-cols-[minmax(0,2.2fr)_minmax(0,1.3fr)_110px_80px_120px_72px] gap-4 border-b border-line bg-elevated/40 px-4 py-2 text-[11px] font-medium uppercase tracking-wide text-subtle md:grid">
          <span>Repository</span><span>Branch / commit</span><span>Status</span><span className="text-right">Files</span><span>Last indexed</span><span />
        </div>
        {repos.loading ? (
          <div className="space-y-2 p-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-10" />)}</div>
        ) : !repos.data?.length ? (
          <EmptyState icon={<FolderGit2 className="size-4" />} title="No repositories indexed" action={<Button variant="primary" icon={<Plus className="size-3.5" />} onClick={() => setOpen(true)}>Add repository</Button>}>
            Add a GitHub URL to download, chunk and index its code.
          </EmptyState>
        ) : !rows.length ? (
          <EmptyState icon={<SearchX className="size-4" />} title="No repositories match">Clear the filter to see all repositories.</EmptyState>
        ) : (
          <ul className="divide-y divide-line">
            {rows.map((r) => (
              <li
                key={r.id}
                onClick={() => navigate(`/repositories/${r.id}`)}
                className="grid cursor-pointer grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-hover/50 md:grid-cols-[minmax(0,2.2fr)_minmax(0,1.3fr)_110px_80px_120px_72px]"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <RepoAvatar owner={r.owner} name={r.name} />
                  <div className="min-w-0">
                    <Link to={`/repositories/${r.id}`} onClick={(e) => e.stopPropagation()} className="block truncate text-[13px] hover:underline">
                      <span className="text-muted">{r.owner}/</span><span className="font-medium">{r.name}</span>
                    </Link>
                    {r.status === 'failed' && r.error && <div className="truncate text-xs text-red-400" title={r.error}>{r.error}</div>}
                  </div>
                </div>
                <div className="col-start-1 min-w-0 truncate pl-10 font-mono text-xs text-muted md:col-start-auto md:pl-0">
                  {r.ref} <span className="text-subtle">· {shortSha(r.sha)}</span>
                </div>
                <div className="col-start-2 row-start-1 md:col-start-auto md:row-start-auto"><StatusBadge status={r.status} title={r.error ?? undefined} /></div>
                <div className="hidden text-right text-[13px] tabular-nums text-muted md:block">{r.status === 'ready' ? num(r.file_count) : '—'}</div>
                <div className="hidden text-xs text-muted md:block" title={fullDate(r.updated_at)}>{timeAgo(r.updated_at)}</div>
                <div className="hidden justify-end gap-1 md:flex" onClick={(e) => e.stopPropagation()}>
                  {r.status === 'failed' && (
                    <button title="Retry indexing" aria-label="Retry indexing" onClick={() => start(r.url, r.ref)} className="rounded p-1.5 text-subtle hover:bg-hover hover:text-fg"><RefreshCw className="size-3.5" /></button>
                  )}
                  <a href={r.url} target="_blank" rel="noreferrer" title="Open on GitHub" aria-label="Open on GitHub" className="rounded p-1.5 text-subtle hover:bg-hover hover:text-fg"><ExternalLink className="size-3.5" /></a>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <AddRepoDialog open={open} onClose={() => setOpen(false)} />
    </div>
  )
}
