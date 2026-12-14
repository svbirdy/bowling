import { useCallback, useEffect, useState } from 'react'
import type { DateRange } from './dateRange.ts'
import { fetchHistory, historyKey, invalidateHistory, isFresh, peekHistory } from './historyCache.ts'
import type { ScoreHistoryEntry } from './types.ts'

export interface ScoreHistoryState {
  /** Die vollständige Historie im Zeitraum; erst gesetzt, wenn alle Seiten geladen sind (oder aus dem Zwischenspeicher) */
  data: ScoreHistoryEntry[] | undefined
  error: Error | undefined
  /** Es wird geladen – auch im Hintergrund, während gespeicherte Daten schon angezeigt werden */
  loading: boolean
  /** Bisher geladene Ergebnisse (für eine Fortschrittsanzeige während des ersten Ladens) */
  loaded: number
  /** Lädt neu, am Zwischenspeicher vorbei */
  reload: () => void
}

interface Result {
  key: string
  data?: ScoreHistoryEntry[]
  error?: Error
}

/**
 * Die vollständige Ergebnis-Historie eines Zeitraums. Sie wird seitenweise geladen und zwischengespeichert:
 * Aktuelle Daten kommen ohne Anfrage aus dem Speicher, ältere werden sofort angezeigt und im Hintergrund erneuert.
 * Bisherige Daten bleiben auch beim Wechsel des Zeitraums sichtbar, bis die neuen da sind.
 */
export function useScoreHistory(range: DateRange = {}): ScoreHistoryState {
  const [version, setVersion] = useState(0)
  const [result, setResult] = useState<Result>()
  const [progress, setProgress] = useState({ key: '', loaded: 0 })
  const key = `${historyKey(range)}#${version}`
  const cached = peekHistory(range)

  useEffect(() => {
    // Aktuelle Daten aus dem Zwischenspeicher: keine Anfrage nötig (die Anzeige leitet sie beim Rendern ab).
    const entry = peekHistory(range)
    if (entry && isFresh(entry)) return

    let cancelled = false
    const { promise, unsubscribe } = fetchHistory(range, (loaded) => !cancelled && setProgress({ key, loaded }))
    promise.then(
      (data) => !cancelled && setResult({ key, data }),
      (e: unknown) =>
        !cancelled &&
        setResult((prev) => ({ key, data: entry?.data ?? prev?.data, error: e instanceof Error ? e : new Error(String(e)) })),
    )
    return () => {
      cancelled = true
      unsubscribe()
    }
    // `range` ist je Render ein neues Objekt; maßgeblich sind die Werte in `key`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  const from = range.from
  const to = range.to
  const reload = useCallback(() => {
    invalidateHistory({ from, to })
    setVersion((v) => v + 1)
  }, [from, to])

  const own = result?.key === key ? result : undefined
  // Wird zum Rendern ausgewertet; der Effekt prüft danach erneut und lädt, falls die Daten inzwischen veraltet sind.
  const fromCache = !own && cached !== undefined && isFresh(cached)
  return {
    // Vorrang: Ergebnis dieses Ladevorgangs, dann der Zwischenspeicher, dann die Daten des vorigen Zeitraums
    data: own?.data ?? cached?.data ?? result?.data,
    error: own?.error,
    loading: !own && !fromCache,
    loaded: progress.key === key ? progress.loaded : 0,
    reload,
  }
}
