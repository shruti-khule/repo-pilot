import { useState } from 'react'
import { CircleCheck, CircleX, Monitor, Moon, RefreshCw, Sparkles, Sun } from 'lucide-react'
import { RepoSelect } from '../components/RepoSelect'
import { Badge, Button, Card, Notice, PageHeader, Spinner, cx } from '../components/ui'
import { API_BASE, api, ApiError } from '../lib/api'
import { errorMessage, timeAgo } from '../lib/format'
import { useHealth } from '../lib/health'
import { useTheme, type ThemePref } from '../lib/theme'
import { useRepos } from '../lib/useRepos'

/** Endpoints this frontend calls. Checked against the backend's OpenAPI document. */
const USED: { method: string; path: string; use: string }[] = [
  { method: 'get', path: '/repos', use: 'GitHub preview in Add repository, Overview tab' },
  { method: 'post', path: '/repos/ingest', use: 'Add / re-index repository' },
  { method: 'get', path: '/repos/ingested', use: 'Dashboard, Repositories, Assistant' },
  { method: 'get', path: '/repos/ingested/{repo_id}', use: 'Repository details' },
  { method: 'get', path: '/repos/ingested/{repo_id}/files', use: 'File tree, stats, languages' },
  { method: 'get', path: '/repos/ingested/{repo_id}/chunks', use: 'File viewer, outline, inspect panel' },
  { method: 'get', path: '/repos/ingested/{repo_id}/search', use: 'Search tab, Assistant' },
  { method: 'post', path: '/repos/ingested/{repo_id}/embed', use: 'Generate embeddings' },
  { method: 'post', path: '/repos/ingested/{repo_id}/ask', use: 'LLM answers in the Assistant' },
]

const GAPS = [
  'No endpoint reports the embedding provider, model or whether VOYAGE_API_KEY is set. Use the probe below to test a repository.',
  'No chunk or embedding counts per repository, so the dashboard shows files and lines but not chunk totals.',
  'No raw file endpoint: files are rebuilt from their indexed chunks (exact for every indexed line).',
  'No endpoint reports the LLM provider or model up front; the model name appears on each answer once one comes back.',
  'Indexing is one long request with no progress events, so progress shows elapsed time only.',
  'No delete endpoint, so repositories cannot be removed from the UI.',
  'No CORS middleware: the frontend reaches the backend through the Vite proxy at /api.',
]

export function Settings() {
  const { health, recheck } = useHealth()
  const { theme, setTheme } = useTheme()
  const repos = useRepos()
  const ready = repos.data?.filter((r) => r.status === 'ready') ?? []
  const [probeRepo, setProbeRepo] = useState<number | null>(null)
  const [probe, setProbe] = useState<{ loading: boolean; ok?: boolean; msg?: string }>({ loading: false })

  const paths = health.doc?.paths ?? {}
  const extra = Object.entries(paths).flatMap(([p, methods]) =>
    Object.keys(methods).filter((m) => !USED.some((u) => u.path === p && u.method === m)).map((m) => ({ method: m, path: p })),
  )

  const runProbe = async () => {
    const id = probeRepo ?? ready[0]?.id
    if (!id) return
    setProbe({ loading: true })
    try {
      const hits = await api.search(id, 'main entry point', { mode: 'semantic', limit: 1 })
      setProbe({ loading: false, ok: true, msg: `Semantic search works for this repository (${hits.length} hit returned).` })
    } catch (e) {
      const conflict = e instanceof ApiError && e.status === 409
      setProbe({ loading: false, ok: false, msg: conflict ? `${errorMessage(e)}.` : `Semantic search failed: ${errorMessage(e)}` })
    }
  }

  return (
    <div className="mx-auto max-w-3xl px-5 py-8 md:px-8">
      <PageHeader title="Settings" description="Backend connection, embeddings and appearance." />

      <section className="space-y-6">
        <Card>
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <h2 className="text-[13px] font-medium">Backend connection</h2>
            <Button size="sm" variant="ghost" icon={<RefreshCw className="size-3" />} onClick={recheck}>Check again</Button>
          </div>
          <div className="space-y-4 p-4">
            <div className="flex items-center gap-3">
              {health.state === 'checking' ? <Spinner /> : health.state === 'online' ? <CircleCheck className="size-5 text-emerald-500" /> : <CircleX className="size-5 text-red-400" />}
              <div className="flex-1">
                <div className="text-[13px] font-medium">
                  {health.state === 'online' ? `Connected to ${health.doc?.info.title ?? 'backend'}` : health.state === 'offline' ? 'Not connected' : 'Checking…'}
                  {health.doc && <span className="ml-2 font-normal text-subtle">v{health.doc.info.version}</span>}
                </div>
                <div className="text-xs text-muted">
                  {health.state === 'offline' ? health.error : health.latencyMs != null ? `${health.latencyMs} ms round trip` : ''}
                  {health.checkedAt && <span className="text-subtle"> · checked {timeAgo(new Date(health.checkedAt).toISOString())}</span>}
                </div>
              </div>
            </div>
            <dl className="grid grid-cols-[120px_1fr] gap-y-2 text-[13px]">
              <dt className="text-subtle">API base</dt><dd className="font-mono text-xs">{API_BASE}{API_BASE === '/api' && <span className="text-subtle"> → proxied by Vite to BACKEND_URL</span>}</dd>
            </dl>
            {health.doc && (
              <div className="overflow-hidden rounded-md border border-line">
                {USED.map((u) => {
                  const ok = !!paths[u.path]?.[u.method]
                  return (
                    <div key={u.method + u.path} className="flex items-center gap-3 border-b border-line px-3 py-1.5 text-xs last:border-0">
                      {ok ? <CircleCheck className="size-3.5 shrink-0 text-emerald-500" /> : <CircleX className="size-3.5 shrink-0 text-red-400" />}
                      <span className="w-10 font-mono uppercase text-subtle">{u.method}</span>
                      <span className="min-w-0 flex-1 truncate font-mono">{u.path}</span>
                      <span className="hidden text-subtle sm:block">{u.use}</span>
                    </div>
                  )
                })}
                {extra.map((u) => (
                  <div key={u.method + u.path} className="flex items-center gap-3 border-t border-line bg-accent-soft px-3 py-1.5 text-xs">
                    <Badge tone="accent">new</Badge>
                    <span className="w-10 font-mono uppercase text-subtle">{u.method}</span>
                    <span className="min-w-0 flex-1 truncate font-mono">{u.path}</span>
                    <span className="hidden text-subtle sm:block">Not used by the UI yet</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Card>

        <Card>
          <div className="border-b border-line px-4 py-3"><h2 className="text-[13px] font-medium">Embeddings</h2></div>
          <div className="space-y-4 p-4 text-[13px]">
            <dl className="grid grid-cols-[120px_1fr] gap-y-2">
              <dt className="text-subtle">Provider</dt><dd>Voyage AI <span className="text-subtle">(the only provider the backend supports)</span></dd>
              <dt className="text-subtle">Model</dt><dd><span className="font-mono text-xs">VOYAGE_MODEL</span> <span className="text-subtle">· backend default</span> <span className="font-mono text-xs">voyage-code-4</span></dd>
              <dt className="text-subtle">Status</dt><dd className="text-muted">Not reported by the API. Without <span className="font-mono text-xs">VOYAGE_API_KEY</span> the backend runs keyword search only.</dd>
            </dl>
            <div className="rounded-md border border-line p-3">
              <div className="mb-2 text-xs text-muted">Check semantic search on a repository. This embeds one short query with Voyage.</div>
              <div className="flex flex-wrap items-center gap-2">
                <RepoSelect repos={ready} value={probeRepo ?? ready[0]?.id ?? null} onChange={setProbeRepo} />
                <Button icon={<Sparkles className="size-3.5" />} onClick={runProbe} loading={probe.loading} disabled={!ready.length}>Probe semantic search</Button>
              </div>
              {probe.msg && <Notice tone={probe.ok ? 'accent' : 'amber'} className="mt-3">{probe.msg}</Notice>}
            </div>
          </div>
        </Card>

        <Card>
          <div className="border-b border-line px-4 py-3"><h2 className="text-[13px] font-medium">Answers (LLM)</h2></div>
          <div className="p-4 text-[13px]">
            <dl className="grid grid-cols-[120px_1fr] gap-y-2">
              <dt className="text-subtle">API</dt><dd>Any OpenAI-compatible chat API <span className="text-subtle">· backend default</span> <span className="font-mono text-xs">api.groq.com/openai/v1</span></dd>
              <dt className="text-subtle">Model</dt><dd><span className="font-mono text-xs">LLM_MODEL</span> <span className="text-subtle">· backend default</span> <span className="font-mono text-xs">openai/gpt-oss-120b</span></dd>
              <dt className="text-subtle">Status</dt><dd className="text-muted">Not reported by the API. Without <span className="font-mono text-xs">LLM_API_KEY</span>, Answer mode in the Assistant says so and offers search instead. Each answer shows the model that wrote it.</dd>
            </dl>
          </div>
        </Card>

        <Card>
          <div className="border-b border-line px-4 py-3"><h2 className="text-[13px] font-medium">Appearance</h2></div>
          <div className="grid grid-cols-3 gap-3 p-4">
            {([['dark', 'Dark', Moon], ['light', 'Light', Sun], ['system', 'System', Monitor]] as [ThemePref, string, typeof Moon][]).map(([v, label, Icon]) => (
              <button key={v} onClick={() => setTheme(v)} aria-pressed={theme === v} className={cx('flex flex-col items-center gap-2 rounded-lg border p-4 text-[13px] transition-colors', theme === v ? 'border-accent bg-accent-soft text-fg' : 'border-line text-muted hover:border-line-strong hover:text-fg')}>
                <Icon className="size-4" />{label}
              </button>
            ))}
          </div>
        </Card>

        <Card>
          <div className="border-b border-line px-4 py-3"><h2 className="text-[13px] font-medium">Not supported by the backend yet</h2></div>
          <ul className="space-y-2 p-4 text-[13px] text-muted">
            {GAPS.map((g) => <li key={g} className="flex gap-2"><span className="mt-2 size-1 shrink-0 rounded-full bg-subtle" />{g}</li>)}
          </ul>
        </Card>
      </section>
    </div>
  )
}
