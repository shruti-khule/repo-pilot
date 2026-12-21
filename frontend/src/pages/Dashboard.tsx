import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { ArrowRight, Bot, FileCode, FolderGit2, Info, Layers, Plus, Rows3 } from 'lucide-react'
import { AddRepoDialog, normalizeRepoUrl } from '../components/AddRepoDialog'
import { LanguageBar } from '../components/LanguageBar'
import { RepoAvatar } from '../components/RepoAvatar'
import { Stat } from '../components/Stat'
import { Button, Card, EmptyState, ErrorState, Input, Skeleton, StatusBadge } from '../components/ui'
import { api, type FileRecord } from '../lib/api'
import { languageBreakdown } from '../lib/files'
import { compact, num, shortSha, timeAgo } from '../lib/format'
import { useIngest } from '../lib/ingest'
import { useAsync } from '../lib/useAsync'
import { useRepos } from '../lib/useRepos'

const MAX_REPOS_FOR_LINES = 12

export function Dashboard() {
  const repos = useRepos()
  const { start } = useIngest()
  const [open, setOpen] = useState(false)
  const [quick, setQuick] = useState('')

  const ready = repos.data?.filter((r) => r.status === 'ready') ?? []
  const failed = repos.data?.filter((r) => r.status === 'failed').length ?? 0
  const indexing = repos.data?.filter((r) => r.status === 'ingesting').length ?? 0
  const totalFiles = ready.reduce((s, r) => s + r.file_count, 0)
  const readyKey = ready.map((r) => r.id).join(',')

  // Line counts and languages come from each ready repo's file list.
  const files = useAsync(async (signal) => {
    const ids = readyKey ? readyKey.split(',').map(Number).slice(0, MAX_REPOS_FOR_LINES) : []
    const lists = await Promise.all(ids.map((id) => api.listFiles(id, undefined, signal)))
    return lists.flat() as FileRecord[]
  }, [readyKey])

  const lines = files.data?.reduce((s, f) => s + f.line_count, 0) ?? 0
  const langs = files.data ? languageBreakdown(files.data) : []

  const quickUrl = normalizeRepoUrl(quick)
  const quickSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (!quickUrl) return setOpen(true)
    start(quickUrl, null)
    setQuick('')
  }

  return (
    <div className="mx-auto max-w-6xl px-5 py-8 md:px-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[20px] font-semibold tracking-tight">Dashboard</h1>
          <p className="mt-1 text-[13px] text-muted">Your indexed repositories at a glance.</p>
        </div>
        <Button variant="primary" icon={<Plus className="size-3.5" />} onClick={() => setOpen(true)}>Add repository</Button>
      </div>

      {repos.error != null && <div className="mb-6"><ErrorState error={repos.error} onRetry={() => repos.reload()} /></div>}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Repositories" icon={<FolderGit2 className="size-3.5" />} loading={repos.loading} value={num(ready.length)}
          sub={<>{indexing > 0 && <span className="text-amber-500">{indexing} indexing · </span>}{failed > 0 ? `${failed} failed` : 'ready to search'}</>} />
        <Stat label="Files indexed" icon={<FileCode className="size-3.5" />} loading={repos.loading} value={num(totalFiles)} sub="across ready repositories" />
        <Stat label="Lines of code" icon={<Rows3 className="size-3.5" />} loading={repos.loading || files.loading} value={compact(lines)}
          sub={ready.length > MAX_REPOS_FOR_LINES ? `${MAX_REPOS_FOR_LINES} most recent repos` : 'in indexed files'} />
        <Stat label="Chunks" icon={<Layers className="size-3.5" />} value={<span className="text-subtle">—</span>}
          sub={<span className="inline-flex items-center gap-1" title="The backend has no endpoint that returns chunk counts. /chunks returns chunk content and is capped at 1000 per request."><Info className="size-3" />Not exposed by the API</span>} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <h2 className="text-[13px] font-medium">Recently indexed</h2>
            <Link to="/repositories" className="inline-flex items-center gap-1 text-xs text-muted hover:text-fg">View all<ArrowRight className="size-3" /></Link>
          </div>
          {repos.loading ? (
            <div className="space-y-2 p-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-10" />)}</div>
          ) : !repos.data?.length ? (
            <EmptyState icon={<FolderGit2 className="size-4" />} title="No repositories yet" action={<Button variant="primary" icon={<Plus className="size-3.5" />} onClick={() => setOpen(true)}>Add your first repository</Button>}>
              Index a GitHub repository to browse its code and search it.
            </EmptyState>
          ) : (
            <ul className="divide-y divide-line">
              {repos.data.slice(0, 6).map((r) => (
                <li key={r.id}>
                  <Link to={`/repositories/${r.id}`} className="flex items-center gap-3 px-4 py-2.5 hover:bg-hover/50">
                    <RepoAvatar owner={r.owner} name={r.name} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13px]"><span className="text-muted">{r.owner}/</span><span className="font-medium">{r.name}</span></div>
                      <div className="truncate font-mono text-[11px] text-subtle">{r.ref} · {shortSha(r.sha)}</div>
                    </div>
                    <span className="hidden text-xs tabular-nums text-muted sm:block">{r.status === 'ready' ? `${num(r.file_count)} files` : ''}</span>
                    <StatusBadge status={r.status} title={r.error ?? undefined} />
                    <span className="hidden w-24 text-right text-xs text-subtle md:block">{timeAgo(r.updated_at)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <div className="space-y-6">
          <Card className="p-4">
            <h2 className="text-[13px] font-medium">Quick add</h2>
            <p className="mt-1 text-xs text-muted">Index a public GitHub repository on its default branch.</p>
            <form onSubmit={quickSubmit} className="mt-3 flex gap-2">
              <Input value={quick} onChange={(e) => setQuick(e.target.value)} placeholder="owner/repo or URL" spellCheck={false} aria-label="GitHub repository" />
              <Button type="submit" variant="primary" disabled={!quick.trim()}>Index</Button>
            </form>
            <button onClick={() => setOpen(true)} className="mt-2 text-xs text-subtle hover:text-fg">Pick a branch or tag…</button>
          </Card>

          <Card className="p-4">
            <h2 className="mb-3 text-[13px] font-medium">Languages</h2>
            {files.loading && repos.loading ? <Skeleton className="h-16" /> : langs.length ? <LanguageBar items={langs} /> : <p className="text-xs text-subtle">Appears once a repository is indexed.</p>}
          </Card>

          <Link to="/assistant" className="group flex items-center gap-3 rounded-lg border border-line bg-panel p-4 hover:border-line-strong">
            <div className="grid size-8 place-items-center rounded-md bg-accent-soft text-accent"><Bot className="size-4" /></div>
            <div className="flex-1">
              <div className="text-[13px] font-medium">Ask about your code</div>
              <div className="text-xs text-muted">Keyword, semantic and hybrid search</div>
            </div>
            <ArrowRight className="size-4 text-subtle transition-transform group-hover:translate-x-0.5" />
          </Link>
        </div>
      </div>
      <AddRepoDialog open={open} onClose={() => setOpen(false)} />
    </div>
  )
}
