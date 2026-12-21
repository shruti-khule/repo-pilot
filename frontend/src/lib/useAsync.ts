import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'

export interface AsyncState<T> {
  data: T | undefined
  error: unknown
  loading: boolean
  /** Re-run the loader. `silent` keeps the current data on screen (for polling). */
  reload: (silent?: boolean) => void
}

/** Load data for a component and reload when `deps` change. Stale responses are dropped. */
export function useAsync<T>(loader: (signal: AbortSignal) => Promise<T>, deps: unknown[]): AsyncState<T> {
  const [data, setData] = useState<T>()
  const [error, setError] = useState<unknown>()
  const [loading, setLoading] = useState(true)
  const [tick, setTick] = useState(0)
  const silentRef = useRef(false)
  const loaderRef = useRef(loader)
  useLayoutEffect(() => {
    loaderRef.current = loader
  })

  useEffect(() => {
    const ctrl = new AbortController()
    if (!silentRef.current) setLoading(true)
    silentRef.current = false
    loaderRef.current(ctrl.signal).then(
      (d) => {
        if (ctrl.signal.aborted) return
        setData(d)
        setError(undefined)
        setLoading(false)
      },
      (e) => {
        if (ctrl.signal.aborted) return
        setError(e)
        setLoading(false)
      },
    )
    return () => ctrl.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick])

  const reload = useCallback((silent = false) => {
    silentRef.current = silent
    setTick((t) => t + 1)
  }, [])

  return { data, error, loading, reload }
}

/** Call `fn` every `ms` while `active` is true. */
export function useInterval(fn: () => void, ms: number, active: boolean) {
  const ref = useRef(fn)
  useLayoutEffect(() => {
    ref.current = fn
  })
  useEffect(() => {
    if (!active) return
    const id = setInterval(() => ref.current(), ms)
    return () => clearInterval(id)
  }, [ms, active])
}
