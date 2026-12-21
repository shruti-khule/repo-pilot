import { useState } from 'react'
import { Box, Braces, Check, Copy, ExternalLink, ListTree } from 'lucide-react'
import type { FileRecord, RepoRecord } from '../lib/api'
import { bytes, num } from '../lib/format'
import { languageFromPath } from '../lib/highlight'
import { useFile } from '../lib/useFile'
import { CodeView } from './CodeView'
import { githubBlobUrl } from './repoLinks'
import { Badge, EmptyState, ErrorState, Notice, Spinner, cx } from './ui'

export function FileViewer({ repo, file, line, onLine }: { repo: RepoRecord; file: FileRecord; line?: number; onLine: (n: number) => void }) {
  const content = useFile(repo.id, file.path, file.line_count)
  const [copied, setCopied] = useState(false)
  const [showOutline, setShowOutline] = useState(true)
  const outline = content.data?.outline ?? []

  const copy = async () => {
    if (!content.data) return
    await navigator.clipboard.writeText(content.data.lines.join('\n'))
    setCopied(true)
    setTimeout(() => setCopied(false), 1200)
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2">
        <span className="min-w-0 truncate font-mono text-[12.5px]">{file.path}</span>
        {file.language && <Badge>{file.language}</Badge>}
        <span className="text-xs text-subtle">{num(file.line_count)} lines · {bytes(file.size_bytes)}{content.data ? ` · ${content.data.chunks.length} chunks` : ''}</span>
        <div className="ml-auto flex items-center gap-1">
          {outline.length > 0 && (
            <button onClick={() => setShowOutline((s) => !s)} title="Toggle outline" aria-pressed={showOutline} className={cx('rounded p-1.5 hover:bg-hover', showOutline ? 'text-fg' : 'text-subtle')}><ListTree className="size-3.5" /></button>
          )}
          <button onClick={copy} title="Copy file" aria-label="Copy file" className="rounded p-1.5 text-subtle hover:bg-hover hover:text-fg">{copied ? <Check className="size-3.5 text-emerald-500" /> : <Copy className="size-3.5" />}</button>
          <a href={githubBlobUrl(repo, file.path, line)} target="_blank" rel="noreferrer" title="View on GitHub at this commit" aria-label="View on GitHub" className="rounded p-1.5 text-subtle hover:bg-hover hover:text-fg"><ExternalLink className="size-3.5" /></a>
        </div>
      </div>
      {content.data?.truncated && <Notice tone="amber" className="m-2">This file has more than 1000 chunks; only the first 1000 are shown (backend limit).</Notice>}
      <div className="flex min-h-0 flex-1">
        <div className="min-w-0 flex-1">
          {content.loading && <div className="grid h-full place-items-center"><Spinner /></div>}
          {content.error != null && <div className="p-4"><ErrorState error={content.error} onRetry={() => content.reload()} /></div>}
          {content.data && (content.data.chunks.length === 0
            ? <EmptyState title="Nothing indexed for this file">The file is empty or contains only blank lines.</EmptyState>
            : <CodeView className="h-full" lines={content.data.lines} language={languageFromPath(file.path)} highlight={line ? [line, line] : undefined} />)}
        </div>
        {showOutline && outline.length > 0 && (
          <div className="hidden w-56 shrink-0 overflow-y-auto border-l border-line p-2 lg:block">
            <div className="px-2 pb-1.5 pt-1 text-[11px] font-medium uppercase tracking-wide text-subtle">Outline</div>
            {outline.map((o) => (
              <button key={`${o.symbol}-${o.line}`} onClick={() => onLine(o.line)} title={`Lines ${o.line}–${o.end}`} className={cx('flex w-full items-center gap-1.5 rounded px-2 py-1 text-left text-xs hover:bg-hover', line === o.line ? 'text-fg' : 'text-muted')}>
                {o.kind === 'class' ? <Box className="size-3 shrink-0 text-amber-500" /> : <Braces className="size-3 shrink-0 text-accent" />}
                <span className="truncate font-mono">{o.symbol}</span>
                <span className="ml-auto text-[10px] tabular-nums text-subtle">{o.line}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
