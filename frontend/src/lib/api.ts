/**
 * The one place the frontend talks to the RepoPilot FastAPI backend.
 * Every type below mirrors a Pydantic model in backend/app/schemas.py.
 */

export const API_BASE: string = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') || '/api'

// ---- types (backend/app/schemas.py) ------------------------------------------

export type RepoStatus = 'ingesting' | 'ready' | 'failed'
export type SearchMode = 'keyword' | 'semantic' | 'hybrid'

/** GET /repos?url=  -> live GitHub metadata (not stored). */
export interface RepoSummary {
  name: string
  url: string
  description: string | null
  stars: number
  forks: number
  open_issues: number
  license: string | null
  default_branch: string
  created_at: string
  last_pushed_at: string
  languages: Record<string, number>
  top_contributors: string[]
  latest_releases: string[]
}

export interface IngestRequest {
  url: string
  ref?: string | null
}

/** One ingested repo at one commit. */
export interface RepoRecord {
  id: number
  owner: string
  name: string
  url: string
  ref: string
  sha: string
  status: RepoStatus
  error: string | null
  file_count: number
  created_at: string // naive UTC from SQLite, e.g. "2026-12-21T16:33:57"
  updated_at: string
}

export interface FileRecord {
  path: string
  language: string | null
  size_bytes: number
  line_count: number
}

export interface ChunkRecord {
  id: number
  path: string
  start_line: number
  end_line: number
  kind: string // "window" | "module" | "function" | "class"
  symbol: string | null
  content: string
}

export interface SearchHit extends ChunkRecord {
  score: number
  sources: string[] // "keyword" | "semantic"
}

export interface IngestResult {
  repo: RepoRecord
  files_skipped: Record<string, number>
  cached: boolean
  embedded_chunks: number
  embedding_error: string | null
}

/** POST /repos/ingested/{id}/ask */
export interface AskRequest {
  question: string
  top_k?: number | null // 1-20; null = backend default (ASK_TOP_K)
}

/** One [n] marker in the answer, resolved to the snippet it points at. */
export interface Citation {
  number: number
  chunk_id: number
  path: string
  start_line: number
  end_line: number
}

export interface AskResponse {
  answer: string // Markdown with [n] citation markers
  citations: Citation[] // valid citations, in order of first use
  invalid_citations: number[] // numbers the model cited that were never sent to it
  grounded: boolean // at least one citation and none invalid
  sources: SearchHit[] // every chunk sent to the model; sources[n-1] is snippet [n]
  retrieval_mode: string // "semantic", or "keyword" when the repo has no vectors
  model: string
  finish_reason: string | null // "length" = cut off at LLM_MAX_TOKENS
}

export interface EmbedResult {
  embedded_chunks: number
}

// ---- errors ------------------------------------------------------------------

export class ApiError extends Error {
  /** 0 means the request never got an HTTP answer (backend down, network). */
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
  get isNetwork() {
    return this.status === 0
  }
}

/** FastAPI errors are {"detail": "..."} or, for validation, {"detail": [{msg, loc}, ...]}. */
function messageFrom(body: unknown, fallback: string): string {
  if (body && typeof body === 'object' && 'detail' in body) {
    const detail = (body as { detail: unknown }).detail
    if (typeof detail === 'string') return detail
    if (Array.isArray(detail)) {
      return detail
        .map((d) => {
          const loc = Array.isArray(d?.loc) ? d.loc.filter((p: unknown) => p !== 'query' && p !== 'body').join('.') : ''
          return loc ? `${loc}: ${d?.msg}` : String(d?.msg ?? d)
        })
        .join('; ')
    }
  }
  return fallback
}

// The Vite proxy answers 502/504 with an empty or HTML body when the backend isn't running.
const PROXY_DOWN = 'Cannot reach the RepoPilot backend. Is it running on port 8000?'

async function request<T>(path: string, init?: RequestInit & { signal?: AbortSignal }): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers: { Accept: 'application/json', ...(init?.body ? { 'Content-Type': 'application/json' } : {}), ...init?.headers },
    })
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw e
    throw new ApiError(0, PROXY_DOWN)
  }

  const text = await res.text()
  let body: unknown = undefined
  if (text) {
    try {
      body = JSON.parse(text)
    } catch {
      body = undefined
    }
  }

  if (!res.ok) {
    if (body === undefined && (res.status === 502 || res.status === 503 || res.status === 504 || res.status === 500)) {
      throw new ApiError(0, PROXY_DOWN)
    }
    throw new ApiError(res.status, messageFrom(body, `${res.status} ${res.statusText || 'Request failed'}`))
  }
  if (body === undefined && text) throw new ApiError(res.status, 'The backend returned a response that is not JSON')
  return body as T
}

function qs(params: Record<string, string | number | undefined | null>): string {
  const p = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') p.set(k, String(v))
  const s = p.toString()
  return s ? `?${s}` : ''
}

// ---- endpoints (backend/app/routers/repos.py) --------------------------------

export const api = {
  /** GET /repos?url= : live GitHub metadata for a repo URL. */
  repoSummary: (url: string, signal?: AbortSignal) => request<RepoSummary>(`/repos${qs({ url })}`, { signal }),

  /** POST /repos/ingest : synchronous; returns when download, chunking and embedding are done. */
  ingest: (body: IngestRequest) =>
    request<IngestResult>('/repos/ingest', { method: 'POST', body: JSON.stringify({ url: body.url, ref: body.ref || null }) }),

  /** GET /repos/ingested : newest first. */
  listRepos: (signal?: AbortSignal) => request<RepoRecord[]>('/repos/ingested', { signal }),

  getRepo: (id: number, signal?: AbortSignal) => request<RepoRecord>(`/repos/ingested/${id}`, { signal }),

  listFiles: (id: number, language?: string, signal?: AbortSignal) =>
    request<FileRecord[]>(`/repos/ingested/${id}/files${qs({ language })}`, { signal }),

  /** GET /repos/ingested/{id}/chunks : the backend caps `limit` at 1000. */
  listChunks: (id: number, opts: { path?: string; limit?: number } = {}, signal?: AbortSignal) =>
    request<ChunkRecord[]>(`/repos/ingested/${id}/chunks${qs({ path: opts.path, limit: opts.limit })}`, { signal }),

  search: (id: number, q: string, opts: { mode?: SearchMode; limit?: number } = {}, signal?: AbortSignal) =>
    request<SearchHit[]>(`/repos/ingested/${id}/search${qs({ q, mode: opts.mode, limit: opts.limit })}`, { signal }),

  /** POST /repos/ingested/{id}/embed : embeds chunks that have no vector yet (needs VOYAGE_API_KEY). */
  embed: (id: number) => request<EmbedResult>(`/repos/ingested/${id}/embed`, { method: 'POST' }),

  /** POST /repos/ingested/{id}/ask : retrieves snippets, asks the LLM, checks its [n] citations. 409 when no LLM is configured. */
  ask: (id: number, body: AskRequest, signal?: AbortSignal) =>
    request<AskResponse>(`/repos/ingested/${id}/ask`, { method: 'POST', body: JSON.stringify({ question: body.question, top_k: body.top_k ?? null }), signal }),

  /** FastAPI's schema document: used as a health check and to list what the backend offers. */
  openapi: (signal?: AbortSignal) => request<OpenApiDoc>('/openapi.json', { signal }),
}

export interface OpenApiDoc {
  info: { title: string; version: string }
  paths: Record<string, Record<string, { summary?: string }>>
}
