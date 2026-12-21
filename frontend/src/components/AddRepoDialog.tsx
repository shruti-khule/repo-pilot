import { useEffect, useState, type FormEvent } from 'react'
import { AlertTriangle, GitBranch, Scale, Star } from 'lucide-react'
import { api, type RepoSummary } from '../lib/api'
import { compact, errorMessage } from '../lib/format'
import { parseGitHubUrl } from '../lib/files'
import { useIngest } from '../lib/ingest'
import { Button, Dialog, Field, Input, Spinner } from './ui'

/** Accepts "owner/name", "github.com/owner/name" or a full URL; the backend wants https://github.com/owner/name. */
export function normalizeRepoUrl(input: string): string | null {
  const s = input.trim()
  const short = s.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/)
  if (short) return `https://github.com/${short[1]}/${short[2]}`
  const p = parseGitHubUrl(s)
  return p ? `https://github.com/${p.owner}/${p.name}` : null
}

export function AddRepoDialog({ open, onClose, onStarted }: { open: boolean; onClose: () => void; onStarted?: () => void }) {
  const { start } = useIngest()
  const [url, setUrl] = useState('')
  const [ref, setRef] = useState('')
  const [touched, setTouched] = useState(false)
  const [preview, setPreview] = useState<{ loading: boolean; data?: RepoSummary; error?: string }>({ loading: false })

  const normalized = normalizeRepoUrl(url)

  useEffect(() => {
    if (!open) {
      setUrl(''); setRef(''); setTouched(false); setPreview({ loading: false })
    }
  }, [open])

  // Live GitHub metadata through GET /repos?url=, debounced.
  useEffect(() => {
    if (!normalized) { setPreview({ loading: false }); return }
    const ctrl = new AbortController()
    const t = setTimeout(() => {
      setPreview({ loading: true })
      api.repoSummary(normalized, ctrl.signal).then(
        (data) => setPreview({ loading: false, data }),
        (e) => !ctrl.signal.aborted && setPreview({ loading: false, error: errorMessage(e) }),
      )
    }, 500)
    return () => { clearTimeout(t); ctrl.abort() }
  }, [normalized])

  const submit = (e: FormEvent) => {
    e.preventDefault()
    setTouched(true)
    if (!normalized) return
    start(normalized, ref.trim() || null)
    onStarted?.()
    onClose()
  }

  const topLangs = preview.data ? Object.entries(preview.data.languages).sort((a, b) => b[1] - a[1]).slice(0, 4) : []
  const langTotal = topLangs.reduce((s, [, v]) => s + v, 0) || 1

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Add repository"
      description="Download a public GitHub repository at a commit, then chunk and index it for search."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" type="submit" form="add-repo-form" disabled={!url.trim()}>Index repository</Button>
        </>
      }
    >
      <form id="add-repo-form" onSubmit={submit} className="space-y-4">
        <Field label="GitHub URL" htmlFor="repo-url" hint={touched && !normalized ? <span className="text-red-400">Enter a URL like https://github.com/owner/repo</span> : 'Also accepts owner/repo.'}>
          <Input id="repo-url" value={url} onChange={(e) => setUrl(e.target.value)} onBlur={() => setTouched(true)} placeholder="https://github.com/owner/repo" autoComplete="off" spellCheck={false} aria-invalid={touched && !normalized} />
        </Field>
        <Field label="Branch, tag or commit (optional)" htmlFor="repo-ref" hint={preview.data ? <>Defaults to <span className="font-mono text-muted">{preview.data.default_branch}</span>.</> : "Defaults to the repository's default branch."}>
          <div className="relative">
            <GitBranch className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-subtle" />
            <Input id="repo-ref" value={ref} onChange={(e) => setRef(e.target.value)} placeholder={preview.data?.default_branch ?? 'main'} className="pl-8 font-mono" autoComplete="off" spellCheck={false} />
          </div>
        </Field>

        {normalized && (
          <div className="rounded-md border border-line bg-elevated/50 p-3 text-[13px]">
            {preview.loading && <div className="flex items-center gap-2 text-muted"><Spinner className="size-3.5" />Looking up repository on GitHub…</div>}
            {preview.error && (
              <div className="flex items-start gap-2 text-muted">
                <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-amber-500" />
                <span>Couldn't load details from GitHub: {preview.error}</span>
              </div>
            )}
            {preview.data && (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium">{preview.data.name}</span>
                  <span className="flex items-center gap-3 text-xs text-muted">
                    <span className="inline-flex items-center gap-1"><Star className="size-3" />{compact(preview.data.stars)}</span>
                    {preview.data.license && <span className="inline-flex items-center gap-1"><Scale className="size-3" />{preview.data.license}</span>}
                  </span>
                </div>
                {preview.data.description && <p className="text-xs text-muted">{preview.data.description}</p>}
                {topLangs.length > 0 && (
                  <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-subtle">
                    {topLangs.map(([l, v]) => <span key={l}>{l} {Math.round((v / langTotal) * 100)}%</span>)}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
        <p className="text-xs text-subtle">Indexing runs as one request on the backend and can take a while for large repositories (longer with embeddings on). You can keep using the app while it runs.</p>
      </form>
    </Dialog>
  )
}
