import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from './api.ts'
import type { Game } from './types.ts'

/** Spieltage je nachgeladener Seite */
export const PAGE_DAYS = 10

export interface PagedGames {
  /** Alle bisher geladenen Spiele, der neueste Spieltag zuerst */
  games: Game[] | undefined
  /** Es gibt ältere Spiele, die noch nicht geladen sind */
  hasMore: boolean
  loading: boolean
  error: Error | undefined
  /**
   * Lädt die nächste Seite (ältere Spieltage); ohne Wirkung, solange geladen wird oder nichts mehr kommt.
   * Ist schon die erste Seite fehlgeschlagen, wird sie erneut versucht.
   */
  loadMore: () => void
  /** Übernimmt ein neues oder geändertes Spiel (z. B. von einem anderen Gerät) in die geladene Liste. */
  upsert: (game: Game) => void
  /** Entfernt ein gelöschtes Spiel aus der Liste. */
  remove: (id: number) => void
  /** Lädt die Liste von vorn (z. B. nach einer Verbindungsunterbrechung). */
  reset: () => void
}

/**
 * Fügt ein Spiel in die geladenen Spiele ein oder ersetzt es dort. Es gehört hinein, wenn es zum Spielerfilter passt
 * und sein Spieltag im geladenen Bereich liegt (ältere Spieltage kommen mit der nächsten Seite; beginnt die Liste bei
 * `start`, gehören Spiele ab diesem Tag nicht hinein). Sortiert wie der Server: neuester Spieltag zuerst, innerhalb
 * eines Tages die höhere ID zuerst.
 */
export function mergeGame(
  games: Game[],
  game: Game,
  playerId: number | undefined,
  nextBefore: string | null,
  start: string | null = null,
): Game[] {
  const rest = games.filter((g) => g.id !== game.id)
  const matchesFilter = playerId === undefined || game.entries.some((e) => e.playerId === playerId)
  const inLoadedRange = (nextBefore === null || game.playedOn >= nextBefore) && (start === null || game.playedOn < start)
  if (!matchesFilter || !inLoadedRange) return rest.length === games.length ? games : rest
  return [...rest, game].sort((a, b) => b.playedOn.localeCompare(a.playedOn) || b.id - a.id)
}

interface State {
  key: string
  games: Game[]
  nextBefore: string | null
  /** Die erste Seite ist da */
  started: boolean
}

/**
 * Lädt die Spieleliste seitenweise nach Spieltagen. Wechselt der Spielerfilter oder der Startpunkt, beginnt die Liste
 * von vorn. Seiten enthalten immer ganze Spieltage, daher lassen sie sich einfach aneinanderhängen.
 * @param start Die Liste beginnt mit den Spielen vor diesem Tag (YYYY-MM-DD) statt mit den neuesten.
 */
export function usePagedGames(playerId: number | undefined, start: string | null = null, days = PAGE_DAYS): PagedGames {
  const key = JSON.stringify([playerId ?? null, start, days])
  const [state, setState] = useState<State>({ key, games: [], nextBefore: null, started: false })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<Error>()
  // Laufende Anfrage: verhindert doppeltes Nachladen und verwirft Antworten zu einem alten Filter.
  const inFlight = useRef<string | null>(null)

  // `next` null: die erste Seite (ab dem Startpunkt)
  const fetchPage = useCallback(
    (next: string | null, append: boolean) => {
      const before = next ?? start
      const requestKey = `${key}|${before ?? ''}`
      if (inFlight.current === requestKey) return
      inFlight.current = requestKey
      setLoading(true)
      setError(undefined)
      api.games.page({ playerId, before, days }).then(
        (page) => {
          if (inFlight.current !== requestKey) return
          inFlight.current = null
          setLoading(false)
          setState((prev) => ({
            key,
            games: append && prev.key === key ? [...prev.games, ...page.items] : page.items,
            nextBefore: page.nextBefore,
            started: true,
          }))
        },
        (e: unknown) => {
          if (inFlight.current !== requestKey) return
          inFlight.current = null
          setLoading(false)
          setError(e instanceof Error ? e : new Error(String(e)))
        },
      )
    },
    [key, playerId, start, days],
  )

  // Erste Seite bei Start und bei jedem Filterwechsel
  useEffect(() => {
    fetchPage(null, false)
    return () => {
      inFlight.current = null
    }
  }, [fetchPage])

  const current = state.key === key && state.started
  const hasMore = current && state.nextBefore !== null
  const nextBefore = state.nextBefore

  const loadMore = useCallback(() => {
    if (inFlight.current !== null) return
    // Nach einem Fehler beim ersten Laden: erneut von vorn versuchen
    if (!current) fetchPage(null, false)
    else if (hasMore) fetchPage(nextBefore, true)
  }, [current, hasMore, nextBefore, fetchPage])

  const upsert = useCallback(
    (game: Game) =>
      setState((prev) => {
        if (prev.key !== key || !prev.started) return prev
        const games = mergeGame(prev.games, game, playerId, prev.nextBefore, start)
        return games === prev.games ? prev : { ...prev, games }
      }),
    [key, playerId, start],
  )

  const remove = useCallback(
    (id: number) =>
      setState((prev) => (prev.games.some((g) => g.id === id) ? { ...prev, games: prev.games.filter((g) => g.id !== id) } : prev)),
    [],
  )

  const reset = useCallback(() => {
    inFlight.current = null
    fetchPage(null, false)
  }, [fetchPage])

  return {
    games: current ? state.games : undefined,
    hasMore,
    loading: loading || (!current && !error),
    error,
    loadMore,
    upsert,
    remove,
    reset,
  }
}
