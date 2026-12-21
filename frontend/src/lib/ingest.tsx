import { createContext, useCallback, useContext, useState, type ReactNode } from 'react'
import { api, type IngestResult } from './api'
import { errorMessage } from './format'

/**
 * POST /repos/ingest is one long request that only returns when the repo is fully indexed.
 * Jobs live here, above the router, so they keep running when the user changes page.
 */
export interface IngestJob {
  key: string
  url: string
  ref: string | null
  startedAt: number
  state: 'running' | 'done' | 'error'
  result?: IngestResult
  error?: string
  status?: number
}

interface IngestContextValue {
  jobs: IngestJob[]
  start: (url: string, ref: string | null) => IngestJob
  dismiss: (key: string) => void
  /** Bumped whenever a job finishes, so lists can refetch. */
  version: number
}

const IngestContext = createContext<IngestContextValue | null>(null)

export function IngestProvider({ children }: { children: ReactNode }) {
  const [jobs, setJobs] = useState<IngestJob[]>([])
  const [version, setVersion] = useState(0)

  const update = (key: string, patch: Partial<IngestJob>) =>
    setJobs((js) => js.map((j) => (j.key === key ? { ...j, ...patch } : j)))

  const start = useCallback((url: string, ref: string | null) => {
    const job: IngestJob = { key: `${Date.now()}-${Math.random()}`, url, ref, startedAt: Date.now(), state: 'running' }
    setJobs((js) => [job, ...js])
    // Let lists pick up the new "ingesting" row soon after the backend creates it.
    setTimeout(() => setVersion((v) => v + 1), 1500)
    api.ingest({ url, ref }).then(
      (result) => {
        update(job.key, { state: 'done', result })
        setVersion((v) => v + 1)
      },
      (e) => {
        update(job.key, { state: 'error', error: errorMessage(e), status: (e as { status?: number }).status })
        setVersion((v) => v + 1)
      },
    )
    return job
  }, [])

  const dismiss = useCallback((key: string) => setJobs((js) => js.filter((j) => j.key !== key)), [])

  return <IngestContext.Provider value={{ jobs, start, dismiss, version }}>{children}</IngestContext.Provider>
}

export function useIngest() {
  const ctx = useContext(IngestContext)
  if (!ctx) throw new Error('useIngest must be used inside IngestProvider')
  return ctx
}
