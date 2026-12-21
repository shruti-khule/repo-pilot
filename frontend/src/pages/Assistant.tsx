import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Link, useSearchParams } from 'react-router'
import { ArrowUp, Bot, Info, Plus, SearchX, Sparkles, User, X } from 'lucide-react'
import { InspectPanel } from '../components/InspectPanel'
import { RepoSelect } from '../components/RepoSelect'
import { FallbackNotice, ModePicker, SearchError, hybridFellBack } from '../components/SearchBits'
import { SearchHitCard } from '../components/SearchHitCard'
import { Button, EmptyState, ErrorState, Spinner, cx } from '../components/ui'
import { api, ApiError, type RepoRecord, type SearchHit, type SearchMode } from '../lib/api'
import { useRepos } from '../lib/useRepos'

interface Turn {
  id: string
  query: string
  repoId: number
  repoName: string
  mode: SearchMode
  status: 'loading' | 'done' | 'error'
  hits?: SearchHit[]
  error?: { message: string; status: number }
}

const STORE = 'rp.assistant.turns'
const SUGGESTIONS = [
  'Where is authentication handled?',
  'How are errors returned to the client?',
  'Where is the database connection set up?',
  'Which code talks to external APIs?',
]

function loadTurns(): Turn[] {
  try {
    const t = JSON.parse(sessionStorage.getItem(STORE) || '[]') as Turn[]
    return t.filter((x) => x.status !== 'loading')
  } catch {
    return []
  }
}

export function Assistant() {
  const repos = useRepos()
  const [params, setParams] = useSearchParams()
  const ready = useMemo(() => repos.data?.filter((r) => r.status === 'ready') ?? [], [repos.data])
  const [repoId, setRepoId] = useState<number | null>(() => Number(params.get('repo')) || Number(localStorage.getItem('rp.assistant.repo')) || null)
  const [mode, setMode] = useState<SearchMode>(() => (localStorage.getItem('rp.assistant.mode') as SearchMode) || 'hybrid')
  const [limit, setLimit] = useState(8)
  const [input, setInput] = useState('')
  const [turns, setTurns] = useState<Turn[]>(loadTurns)
  const [inspect, setInspect] = useState<{ repo: RepoRecord; hit: SearchHit } | null>(null)
  const [showNote, setShowNote] = useState(() => localStorage.getItem('rp.assistant.note') !== 'hidden')
  const scroller = useRef<HTMLDivElement>(null)
  const textarea = useRef<HTMLTextAreaElement>(null)

  // Fall back to the most recent ready repo when nothing valid is selected.
  useEffect(() => {
    if (!ready.length) return
    if (!repoId || !ready.some((r) => r.id === repoId)) setRepoId(ready[0].id)
  }, [ready, repoId])

  useEffect(() => {
    if (repoId) localStorage.setItem('rp.assistant.repo', String(repoId))
    if (params.get('repo')) setParams((p) => { const n = new URLSearchParams(p); n.delete('repo'); return n }, { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [repoId])
  useEffect(() => localStorage.setItem('rp.assistant.mode', mode), [mode])
  useEffect(() => sessionStorage.setItem(STORE, JSON.stringify(turns.slice(-30))), [turns])
  // New question: scroll to the bottom. Answer arrived: bring that turn's question to the top.
  const last = turns[turns.length - 1]
  const lastKey = last ? `${last.id}:${last.status}` : ''
  useEffect(() => {
    if (!last || !scroller.current) return
    if (last.status === 'loading') {
      scroller.current.scrollTo({ top: scroller.current.scrollHeight, behavior: 'smooth' })
    } else {
      document.getElementById(`turn-${last.id}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastKey])

  const repo = ready.find((r) => r.id === repoId)

  const send = async (text = input) => {
    const query = text.trim()
    if (!query || !repo) return
    const turn: Turn = { id: `${Date.now()}`, query, repoId: repo.id, repoName: `${repo.owner}/${repo.name}`, mode, status: 'loading' }
    setTurns((t) => [...t, turn])
    setInput('')
    const patch = (p: Partial<Turn>) => setTurns((ts) => ts.map((t) => (t.id === turn.id ? { ...t, ...p } : t)))
    try {
      const hits = await api.search(repo.id, query.slice(0, 500), { mode, limit })
      patch({ status: 'done', hits })
    } catch (e) {
      patch({ status: 'error', error: { message: e instanceof Error ? e.message : String(e), status: e instanceof ApiError ? e.status : -1 } })
    }
  }

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      send()
    }
  }

  useEffect(() => {
    const el = textarea.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`
  }, [input])

  const busy = turns.some((t) => t.status === 'loading')

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2.5 md:px-6">
        <h1 className="mr-2 flex items-center gap-2 text-[14px] font-semibold"><Bot className="size-4 text-accent" />AI Assistant</h1>
        <RepoSelect repos={ready} value={repoId} onChange={setRepoId} />
        <ModePicker value={mode} onChange={setMode} size="sm" />
        <select value={limit} onChange={(e) => setLimit(Number(e.target.value))} aria-label="Results per question" className="h-7 rounded-md border border-line bg-panel px-1.5 text-xs text-muted">
          {[5, 8, 10, 20].map((n) => <option key={n} value={n}>Top {n}</option>)}
        </select>
        {turns.length > 0 && <Button size="sm" variant="ghost" className="ml-auto" icon={<Plus className="size-3.5" />} onClick={() => setTurns([])}>New chat</Button>}
      </div>

      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-3xl px-4 py-6 md:px-6">
          {showNote && (
            <div className="mb-6 flex items-start gap-2.5 rounded-md border border-line bg-elevated/50 px-3 py-2 text-xs text-muted">
              <Info className="mt-0.5 size-3.5 shrink-0" />
              <div className="flex-1">
                Answers here are the most relevant code from the index, with file paths, line numbers and scores. The backend doesn't generate written answers yet, so nothing below is AI-written text.
              </div>
              <button aria-label="Dismiss" onClick={() => { setShowNote(false); localStorage.setItem('rp.assistant.note', 'hidden') }} className="rounded p-0.5 text-subtle hover:text-fg"><X className="size-3" /></button>
            </div>
          )}

          {repos.error != null && <ErrorState error={repos.error} onRetry={() => repos.reload()} />}

          {!repos.loading && repos.error == null && !ready.length && (
            <EmptyState icon={<Bot className="size-4" />} title="Index a repository first" action={<Link to="/repositories" className="text-[13px] text-accent hover:underline">Go to Repositories →</Link>}>
              The assistant searches repositories you've indexed.
            </EmptyState>
          )}

          {ready.length > 0 && turns.length === 0 && (
            <div className="py-10 text-center">
              <div className="mx-auto mb-4 grid size-10 place-items-center rounded-xl border border-line bg-elevated text-accent"><Sparkles className="size-4" /></div>
              <h2 className="text-[15px] font-medium">Ask about {repo ? <span className="font-mono">{repo.owner}/{repo.name}</span> : 'your code'}</h2>
              <p className="mt-1 text-[13px] text-muted">Describe what you're looking for in plain words, or use identifiers.</p>
              <div className="mx-auto mt-6 grid max-w-lg gap-2 sm:grid-cols-2">
                {SUGGESTIONS.map((s) => (
                  <button key={s} onClick={() => send(s)} disabled={!repo} className="rounded-lg border border-line bg-panel px-3 py-2.5 text-left text-[13px] text-muted hover:border-line-strong hover:text-fg">{s}</button>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-6">
            {turns.map((t) => (
              <TurnView key={t.id} turn={t} repo={repos.data?.find((r) => r.id === t.repoId)} onInspect={(r, h) => setInspect({ repo: r, hit: h })} active={inspect?.hit.id} />
            ))}
          </div>
        </div>
      </div>

      <div className="border-t border-line bg-bg px-4 py-3 md:px-6">
        <div className="mx-auto max-w-3xl">
          <div className="flex items-end gap-2 rounded-xl border border-line bg-panel p-2 focus-within:border-accent focus-within:ring-2 focus-within:ring-accent-soft">
            <textarea
              ref={textarea}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={onKey}
              rows={1}
              maxLength={500}
              placeholder={repo ? `Ask about ${repo.owner}/${repo.name}…` : 'Select a repository to start'}
              disabled={!repo}
              aria-label="Question"
              className="max-h-40 min-h-[32px] flex-1 resize-none bg-transparent px-2 py-1.5 text-[13.5px] outline-none placeholder:text-subtle"
            />
            <Button variant="primary" className="size-8 shrink-0 rounded-lg px-0" onClick={() => send()} disabled={!input.trim() || !repo} loading={busy} aria-label="Send">
              {!busy && <ArrowUp className="size-4" />}
            </Button>
          </div>
          <div className="mt-1.5 flex justify-between px-1 text-[11px] text-subtle">
            <span>Enter to search · Shift+Enter for a new line</span>
            <span>{mode} search</span>
          </div>
        </div>
      </div>

      {inspect && <InspectPanel repo={inspect.repo} hit={inspect.hit} onClose={() => setInspect(null)} />}
    </div>
  )
}

function TurnView({ turn, repo, onInspect, active }: { turn: Turn; repo?: RepoRecord; onInspect: (r: RepoRecord, h: SearchHit) => void; active?: number }) {
  const [expanded, setExpanded] = useState(false)
  const hits = turn.hits ?? []
  const shown = expanded ? hits : hits.slice(0, 5)
  const err = turn.error ? new ApiError(turn.error.status === -1 ? 500 : turn.error.status, turn.error.message) : null

  return (
    <div id={`turn-${turn.id}`} className="animate-in scroll-mt-4 space-y-4">
      <div className="flex justify-end gap-2.5">
        <div className="max-w-[85%] rounded-2xl rounded-br-md bg-elevated px-3.5 py-2 text-[13.5px] whitespace-pre-wrap">{turn.query}</div>
        <div className="grid size-7 shrink-0 place-items-center rounded-full border border-line text-subtle"><User className="size-3.5" /></div>
      </div>
      <div className="flex gap-2.5">
        <div className="grid size-7 shrink-0 place-items-center rounded-full bg-accent-soft text-accent"><Bot className="size-3.5" /></div>
        <div className="min-w-0 flex-1 space-y-3">
          <div className="pt-1 text-[13px] text-muted">
            {turn.status === 'loading' && <span className="inline-flex items-center gap-2"><Spinner className="size-3.5" />Searching {turn.repoName}…</span>}
            {turn.status === 'done' && (hits.length
              ? <>Found <span className="text-fg">{hits.length}</span> relevant chunk{hits.length === 1 ? '' : 's'} in <span className="font-mono text-fg">{turn.repoName}</span> <span className="text-subtle">· {turn.mode}</span></>
              : null)}
          </div>
          {turn.status === 'error' && err && <SearchError error={err} mode={turn.mode} />}
          {turn.status === 'done' && hits.length === 0 && (
            <div className="rounded-lg border border-line"><EmptyState icon={<SearchX className="size-4" />} title="No matches">Try other words, a symbol or file name, or a different mode.</EmptyState></div>
          )}
          {turn.status === 'done' && hybridFellBack(turn.mode, hits) && <FallbackNotice />}
          {shown.map((h, i) => (
            <SearchHitCard key={h.id} hit={h} rank={i + 1} topScore={hits[0]?.score ?? 0} mode={turn.mode} active={active === h.id} onInspect={() => repo && onInspect(repo, h)} />
          ))}
          {hits.length > 5 && (
            <button onClick={() => setExpanded((e) => !e)} className={cx('text-xs text-subtle hover:text-fg')}>
              {expanded ? 'Show fewer' : `Show ${hits.length - 5} more`}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
