import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Link, useSearchParams } from 'react-router'
import { ArrowUp, Bot, KeyRound, MessageSquareText, Plus, Search, SearchX, Sparkles, User } from 'lucide-react'
import { AnswerView } from '../components/AnswerView'
import { InspectPanel } from '../components/InspectPanel'
import { RepoSelect } from '../components/RepoSelect'
import { FallbackNotice, ModePicker, SearchError, hybridFellBack } from '../components/SearchBits'
import { SearchHitCard } from '../components/SearchHitCard'
import { Button, EmptyState, ErrorState, Notice, Segmented, Spinner, cx } from '../components/ui'
import { api, ApiError, type AskResponse, type RepoRecord, type SearchHit, type SearchMode } from '../lib/api'
import { useRepos } from '../lib/useRepos'

type Kind = 'answer' | 'search'

interface Turn {
  id: string
  kind: Kind
  query: string
  repoId: number
  repoName: string
  mode: SearchMode
  status: 'loading' | 'done' | 'error'
  hits?: SearchHit[]
  answer?: AskResponse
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
    return t.filter((x) => x.status !== 'loading').map((x) => ({ ...x, kind: x.kind ?? 'search' }))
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
  const [kind, setKind] = useState<Kind>(() => (localStorage.getItem('rp.assistant.kind') as Kind) || 'answer')
  const [limit, setLimit] = useState(8)
  const [topK, setTopK] = useState(0) // 0 = backend default (ASK_TOP_K)
  const [input, setInput] = useState('')
  const [turns, setTurns] = useState<Turn[]>(loadTurns)
  const [inspect, setInspect] = useState<{ repo: RepoRecord; hit: SearchHit } | null>(null)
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
  useEffect(() => localStorage.setItem('rp.assistant.kind', kind), [kind])
  useEffect(() => sessionStorage.setItem(STORE, JSON.stringify(turns.slice(-20))), [turns])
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

  const send = async (text = input, as: Kind = kind) => {
    const query = text.trim()
    if (!query || !repo) return
    const turn: Turn = { id: `${Date.now()}`, kind: as, query, repoId: repo.id, repoName: `${repo.owner}/${repo.name}`, mode, status: 'loading' }
    setTurns((t) => [...t, turn])
    setInput('')
    const patch = (p: Partial<Turn>) => setTurns((ts) => ts.map((t) => (t.id === turn.id ? { ...t, ...p } : t)))
    try {
      if (as === 'answer') {
        const answer = await api.ask(repo.id, { question: query.slice(0, 2000), top_k: topK || null })
        patch({ status: 'done', answer })
      } else {
        const hits = await api.search(repo.id, query.slice(0, 500), { mode, limit })
        patch({ status: 'done', hits })
      }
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
        <Segmented<Kind>
          size="sm"
          label="Response type"
          value={kind}
          onChange={setKind}
          options={[
            { value: 'answer', label: <><MessageSquareText className="size-3.5" />Answer</>, title: 'The LLM writes an answer from the most relevant code and cites it' },
            { value: 'search', label: <><Search className="size-3.5" />Search</>, title: 'Only list the matching code, no LLM' },
          ]}
        />
        {kind === 'search' ? (
          <>
            <ModePicker value={mode} onChange={setMode} size="sm" />
            <select value={limit} onChange={(e) => setLimit(Number(e.target.value))} aria-label="Results per question" className="h-7 rounded-md border border-line bg-panel px-1.5 text-xs text-muted">
              {[5, 8, 10, 20].map((n) => <option key={n} value={n}>Top {n}</option>)}
            </select>
          </>
        ) : (
          <select value={topK} onChange={(e) => setTopK(Number(e.target.value))} aria-label="Snippets sent to the model" title="How many code snippets the model reads. More gives more context but uses more tokens." className="h-7 rounded-md border border-line bg-panel px-1.5 text-xs text-muted">
            <option value={0}>Default sources</option>
            {[3, 4, 6, 8, 10, 12, 16, 20].map((n) => <option key={n} value={n}>{n} sources</option>)}
          </select>
        )}
        {turns.length > 0 && <Button size="sm" variant="ghost" className="ml-auto" icon={<Plus className="size-3.5" />} onClick={() => setTurns([])}>New chat</Button>}
      </div>

      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-3xl px-4 py-6 md:px-6">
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
              <p className="mt-1 text-[13px] text-muted">{kind === 'answer' ? 'Get a written answer that cites the code it comes from.' : 'Find the matching code with keyword, semantic or hybrid search.'}</p>
              <div className="mx-auto mt-6 grid max-w-lg gap-2 sm:grid-cols-2">
                {SUGGESTIONS.map((s) => (
                  <button key={s} onClick={() => send(s)} disabled={!repo} className="rounded-lg border border-line bg-panel px-3 py-2.5 text-left text-[13px] text-muted hover:border-line-strong hover:text-fg">{s}</button>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-6">
            {turns.map((t) => (
              <TurnView key={t.id} turn={t} repo={repos.data?.find((r) => r.id === t.repoId)} onInspect={(r, h) => setInspect({ repo: r, hit: h })} active={inspect?.hit.id} onSearchInstead={() => { setKind('search'); send(t.query, 'search') }} />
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
            <span>Enter to {kind === 'answer' ? 'ask' : 'search'} · Shift+Enter for a new line</span>
            <span>{kind === 'answer' ? 'LLM answer with citations' : `${mode} search`}</span>
          </div>
        </div>
      </div>

      {inspect && <InspectPanel repo={inspect.repo} hit={inspect.hit} onClose={() => setInspect(null)} />}
    </div>
  )
}

function TurnView({ turn, repo, onInspect, active, onSearchInstead }: {
  turn: Turn; repo?: RepoRecord; onInspect: (r: RepoRecord, h: SearchHit) => void; active?: number; onSearchInstead: () => void
}) {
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
          {turn.kind === 'answer' ? (
            <AnswerTurn turn={turn} err={err} onInspect={(h) => repo && onInspect(repo, h)} active={active} onSearchInstead={onSearchInstead} />
          ) : (<>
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
          </>)}
        </div>
      </div>
    </div>
  )
}

function AnswerTurn({ turn, err, onInspect, active, onSearchInstead }: {
  turn: Turn; err: ApiError | null; onInspect: (h: SearchHit) => void; active?: number; onSearchInstead: () => void
}) {
  if (turn.status === 'loading') {
    return (
      <div className="space-y-2 pt-1">
        <div className="inline-flex items-center gap-2 text-[13px] text-muted"><Spinner className="size-3.5" />Reading the most relevant code in {turn.repoName} and writing an answer…</div>
        <div className="space-y-2 rounded-lg border border-line p-4">
          <div className="h-3 w-11/12 animate-pulse rounded bg-elevated" />
          <div className="h-3 w-4/5 animate-pulse rounded bg-elevated" />
          <div className="h-3 w-2/3 animate-pulse rounded bg-elevated" />
        </div>
      </div>
    )
  }
  if (turn.status === 'error' && err) {
    if (err.status === 409 && /LLM/i.test(err.message)) {
      return (
        <Notice tone="amber" icon={<KeyRound className="size-3.5 text-amber-500" />}>
          <div className="font-medium text-fg">No LLM is configured on the backend</div>
          <div className="mt-0.5">Set <code className="font-mono">LLM_API_KEY</code> in <code className="font-mono">backend/.env</code> and restart the backend. Groq's free tier is the default; see <code className="font-mono">.env.example</code>.</div>
          <button onClick={onSearchInstead} className="mt-2 text-accent hover:underline">Search the code instead →</button>
        </Notice>
      )
    }
    return (
      <div className="space-y-2">
        <ErrorState error={err} compact />
        <button onClick={onSearchInstead} className="text-xs text-subtle hover:text-fg">Search the code instead →</button>
      </div>
    )
  }
  return turn.answer ? <AnswerView res={turn.answer} onInspect={onInspect} activeId={active} /> : null
}
