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
}

interface State {
  key: string
  games: Game[]
  nextBefore: string | null
  /** Die erste Seite ist da */
  started: boolean
}

/**
 * Lädt die Spieleliste seitenweise nach Spieltagen. Wechselt der Spielerfilter, beginnt die Liste von vorn.
 * Seiten enthalten immer ganze Spieltage, daher lassen sie sich einfach aneinanderhängen.
 */
export function usePagedGames(playerId: number | undefined, days = PAGE_DAYS): PagedGames {
  const key = JSON.stringify([playerId ?? null, days])
  const [state, setState] = useState<State>({ key, games: [], nextBefore: null, started: false })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<Error>()
  // Laufende Anfrage: verhindert doppeltes Nachladen und verwirft Antworten zu einem alten Filter.
  const inFlight = useRef<string | null>(null)

  const fetchPage = useCallback(
    (before: string | null, append: boolean) => {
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
    [key, playerId, days],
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

  return {
    games: current ? state.games : undefined,
    hasMore,
    loading: loading || (!current && !error),
    error,
    loadMore,
  }
}
