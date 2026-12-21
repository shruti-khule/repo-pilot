import { useEffect, useState } from 'react'
import { api, type OpenApiDoc } from './api'

export interface Health {
  state: 'checking' | 'online' | 'offline'
  latencyMs?: number
  doc?: OpenApiDoc
  error?: string
  checkedAt?: number
}

/** Pings FastAPI's /openapi.json (there is no dedicated health endpoint). */
export async function checkHealth(): Promise<Health> {
  const t0 = performance.now()
  try {
    const doc = await api.openapi()
    return { state: 'online', latencyMs: Math.round(performance.now() - t0), doc, checkedAt: Date.now() }
  } catch (e) {
    return { state: 'offline', error: e instanceof Error ? e.message : String(e), checkedAt: Date.now() }
  }
}

export function useHealth(pollMs = 30000) {
  const [health, setHealth] = useState<Health>({ state: 'checking' })
  const [tick, setTick] = useState(0)
  useEffect(() => {
    let alive = true
    const run = () => checkHealth().then((h) => alive && setHealth(h))
    run()
    const id = setInterval(run, pollMs)
    return () => { alive = false; clearInterval(id) }
  }, [pollMs, tick])
  return { health, recheck: () => { setHealth((h) => ({ ...h, state: 'checking' })); setTick((t) => t + 1) } }
}
