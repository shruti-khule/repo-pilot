import { useEffect } from 'react'
import { api } from './api'
import { useIngest } from './ingest'
import { useAsync, useInterval } from './useAsync'

/** All ingested repos. Refreshes after ingests finish and polls while any repo is indexing. */
export function useRepos() {
  const { version, jobs } = useIngest()
  const state = useAsync((signal) => api.listRepos(signal), [])
  const { reload } = state

  useEffect(() => {
    if (version > 0) reload(true)
  }, [version, reload])

  const busy = !!state.data?.some((r) => r.status === 'ingesting') || jobs.some((j) => j.state === 'running')
  useInterval(() => reload(true), 3000, busy)
  return state
}
