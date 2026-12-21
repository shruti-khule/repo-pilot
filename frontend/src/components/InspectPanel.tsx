import { useEffect } from 'react'
import { Link } from 'react-router'
import { ExternalLink, FileCode, FolderTree, X } from 'lucide-react'
import type { RepoRecord, SearchHit } from '../lib/api'
import { languageFromPath } from '../lib/highlight'
import { useFile } from '../lib/useFile'
import { CodeView } from './CodeView'
import { Badge, ErrorState, Spinner } from './ui'
import { githubBlobUrl } from './repoLinks'

/** Side panel showing a search hit inside its whole file, with the matched lines highlighted. */
export function InspectPanel({ repo, hit, onClose }: { repo: RepoRecord; hit: SearchHit; onClose: () => void }) {
  const file = useFile(repo.id, hit.path)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/30" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside role="dialog" aria-label={`Inspect ${hit.path}`} className="animate-slide flex h-full w-full max-w-3xl flex-col border-l border-line-strong bg-panel shadow-2xl shadow-black/40">
        <header className="flex items-start gap-3 border-b border-line px-4 py-3">
          <FileCode className="mt-0.5 size-4 shrink-0 text-subtle" />
          <div className="min-w-0 flex-1">
            <div className="truncate font-mono text-[13px]">{hit.path}</div>
            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted">
              <span>Lines {hit.start_line}–{hit.end_line}</span>
              {hit.symbol && <Badge tone="accent">{hit.symbol}</Badge>}
              <Badge>{hit.kind}</Badge>
              {hit.sources.map((s) => <Badge key={s}>{s}</Badge>)}
            </div>
          </div>
          <Link
            to={`/repositories/${repo.id}?tab=code&path=${encodeURIComponent(hit.path)}&line=${hit.start_line}`}
            className="inline-flex h-7 items-center gap-1.5 rounded-md border border-line px-2 text-xs text-muted hover:bg-hover hover:text-fg"
          >
            <FolderTree className="size-3.5" />Open in browser
          </Link>
          <a href={githubBlobUrl(repo, hit.path, hit.start_line, hit.end_line)} target="_blank" rel="noreferrer" className="inline-flex h-7 items-center gap-1.5 rounded-md border border-line px-2 text-xs text-muted hover:bg-hover hover:text-fg">
            <ExternalLink className="size-3.5" />GitHub
          </a>
          <button onClick={onClose} aria-label="Close" className="rounded p-1 text-subtle hover:bg-hover hover:text-fg"><X className="size-4" /></button>
        </header>
        <div className="min-h-0 flex-1">
          {file.loading && <div className="grid h-full place-items-center"><Spinner /></div>}
          {file.error != null && <div className="p-4"><ErrorState error={file.error} onRetry={() => file.reload()} /></div>}
          {file.data && (
            <CodeView className="h-full" lines={file.data.lines} language={languageFromPath(hit.path)} highlight={[hit.start_line, hit.end_line]} />
          )}
        </div>
      </aside>
    </div>
  )
}
