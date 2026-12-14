import { useSyncExternalStore } from 'react'
import { DEFAULT_RANGE, isRangeKey, type RangeKey } from './dateRange.ts'

export type StatsTab = 'overview' | 'frames' | 'teams' | 'profile' | 'records' | 'duels'

/** Pfad je Statistik-Reiter (ohne führendes #). */
export const STATS_PATHS: Record<StatsTab, string> = {
  overview: '/stats',
  frames: '/stats/frames',
  teams: '/stats/teams',
  profile: '/stats/profile',
  records: '/stats/records',
  duels: '/stats/duels',
}

export type Route =
  | { name: 'games' }
  | { name: 'new-game' }
  | { name: 'game'; id: number }
  | { name: 'players' }
  | { name: 'stats'; tab: StatsTab; range: RangeKey }

export function parseRoute(hash: string): Route {
  const [rawPath, query = ''] = hash.replace(/^#/, '').split('?')
  const path = rawPath || '/'
  const game = /^\/games\/(\d+)$/.exec(path)
  if (game) return { name: 'game', id: Number(game[1]) }
  if (path === '/games/new') return { name: 'new-game' }
  if (path === '/players') return { name: 'players' }
  const tab = (Object.keys(STATS_PATHS) as StatsTab[]).find((t) => STATS_PATHS[t] === path)
  if (tab) {
    const range = new URLSearchParams(query).get('zeitraum')
    return { name: 'stats', tab, range: isRangeKey(range) ? range : DEFAULT_RANGE }
  }
  return { name: 'games' }
}

function subscribe(onChange: () => void) {
  window.addEventListener('hashchange', onChange)
  return () => window.removeEventListener('hashchange', onChange)
}

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash)
  return parseRoute(hash)
}

/** Link zu einem Statistik-Reiter; der Zeitraum bleibt erhalten (Standard wird weggelassen). */
export function statsHref(tab: StatsTab, range: RangeKey): string {
  return `#${STATS_PATHS[tab]}${range === DEFAULT_RANGE ? '' : `?zeitraum=${range}`}`
}

export function navigate(path: string) {
  window.location.hash = path
}
