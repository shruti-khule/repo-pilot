import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { CircleCheck, CircleX, Loader2, X } from 'lucide-react'
import { useIngest, type IngestJob } from '../lib/ingest'
import { num } from '../lib/format'

function elapsed(ms: number) {
  const s = Math.floor(ms / 1000)
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`
}

function JobRow({ job, onDismiss }: { job: IngestJob; onDismiss: () => void }) {
  const [now, setNow] = useState(() => job.startedAt)
  useEffect(() => {
    if (job.state !== 'running') return
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [job.state])

  const name = job.url.replace('https://github.com/', '')
  const r = job.result
  const skipped = r ? Object.values(r.files_skipped).reduce((a, b) => a + b, 0) : 0

  return (
    <div className="animate-in flex gap-2.5 rounded-lg border border-line-strong bg-panel p-3 shadow-xl shadow-black/30">
      <div className="mt-0.5">
        {job.state === 'running' && <Loader2 className="size-4 animate-spin text-amber-500" />}
        {job.state === 'done' && <CircleCheck className="size-4 text-emerald-500" />}
        {job.state === 'error' && <CircleX className="size-4 text-red-400" />}
      </div>
      <div className="min-w-0 flex-1 text-[13px]">
        <div className="truncate font-medium">{name}{job.ref && <span className="font-mono text-subtle"> @{job.ref}</span>}</div>
        {job.state === 'running' && <div className="text-xs text-muted">Downloading, chunking and indexing… {elapsed(now - job.startedAt)}</div>}
        {job.state === 'error' && <div className="text-xs break-words text-red-400">{job.error}</div>}
        {r && (
          <div className="space-y-0.5 text-xs text-muted">
            <div>
              {r.cached ? 'Already indexed at this commit.' : `Indexed ${num(r.repo.file_count)} files${skipped ? `, skipped ${num(skipped)}` : ''}.`}
              {r.embedded_chunks > 0 && ` Embedded ${num(r.embedded_chunks)} chunks.`}
            </div>
            {r.embedding_error && <div className="text-amber-500">Embeddings failed: {r.embedding_error}. Keyword search still works.</div>}
            <Link to={`/repositories/${r.repo.id}`} onClick={onDismiss} className="text-accent hover:underline">Open repository →</Link>
          </div>
        )}
      </div>
      {job.state !== 'running' && (
        <button onClick={onDismiss} aria-label="Dismiss" className="h-fit rounded p-0.5 text-subtle hover:bg-hover hover:text-fg"><X className="size-3.5" /></button>
      )}
    </div>
  )
}

/** Bottom-right stack showing running and finished ingest requests. */
export function IngestTray() {
  const { jobs, dismiss } = useIngest()
  if (!jobs.length) return null
  return (
    <div className="fixed bottom-4 right-4 z-30 flex w-[340px] max-w-[calc(100vw-2rem)] flex-col gap-2" aria-live="polite">
      {jobs.slice(0, 4).map((j) => <JobRow key={j.key} job={j} onDismiss={() => dismiss(j.key)} />)}
    </div>
  )
}
