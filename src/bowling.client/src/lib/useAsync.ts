import { useCallback, useEffect, useState } from 'react'

export interface AsyncState<T> {
  data: T | undefined
  error: Error | undefined
  loading: boolean
  reload: () => void
}

interface Result<T> {
  key: string
  data?: T
  error?: Error
}

/**
 * Lädt Daten asynchron und lädt neu, wenn sich die (serialisierbaren) Abhängigkeiten ändern.
 * Bisherige Daten bleiben während des Neuladens sichtbar.
 */
export function useAsync<T>(load: () => Promise<T>, deps: readonly unknown[]): AsyncState<T> {
  const [version, setVersion] = useState(0)
  const [result, setResult] = useState<Result<T>>()
  const key = JSON.stringify([...deps, version])

  useEffect(() => {
    let cancelled = false
    load().then(
      (data) => !cancelled && setResult({ key, data }),
      (e: unknown) =>
        !cancelled && setResult((prev) => ({ key, data: prev?.data, error: e instanceof Error ? e : new Error(String(e)) })),
    )
    return () => {
      cancelled = true
    }
    // `load` ändert sich bei jedem Render; maßgeblich sind die Abhängigkeiten in `key`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  const reload = useCallback(() => setVersion((v) => v + 1), [])
  return { data: result?.data, error: result?.error, loading: result?.key !== key, reload }
}
