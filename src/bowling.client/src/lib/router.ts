import { useSyncExternalStore } from 'react'
import { DEFAULT_RANGE, isRangeKey, type RangeKey } from './dateRange.ts'
import { isPeriod, type Period } from './gameMonths.ts'

export type StatsTab = 'overview' | 'evenings' | 'attendance' | 'frames' | 'teams' | 'profile' | 'records' | 'duels' | 'handicap'

/** Pfad je Statistik-Reiter (ohne führendes #). */
export const STATS_PATHS: Record<StatsTab, string> = {
  overview: '/stats',
  evenings: '/stats/evenings',
  attendance: '/stats/attendance',
  frames: '/stats/frames',
  teams: '/stats/teams',
  profile: '/stats/profile',
  records: '/stats/records',
  duels: '/stats/duels',
  handicap: '/stats/handicap',
}

export type Route =
  | { name: 'games'; playerId?: number; period?: Period }
  | { name: 'new-game' }
  | { name: 'game'; id: number }
  | { name: 'players' }
  | { name: 'player'; id: number; range: RangeKey }
  | { name: 'stats'; tab: StatsTab; range: RangeKey }

export function parseRoute(hash: string): Route {
  const [rawPath, query = ''] = hash.replace(/^#/, '').split('?')
  const path = rawPath || '/'
  const game = /^\/games\/(\d+)$/.exec(path)
  if (game) return { name: 'game', id: Number(game[1]) }
  if (path === '/games/new') return { name: 'new-game' }
  if (path === '/players') return { name: 'players' }
  const params = new URLSearchParams(query)
  const rawRange = params.get('zeitraum')
  const range = isRangeKey(rawRange) ? rawRange : DEFAULT_RANGE
  const player = /^\/players\/(\d+)$/.exec(path)
  if (player) return { name: 'player', id: Number(player[1]), range }
  const tab = (Object.keys(STATS_PATHS) as StatsTab[]).find((t) => STATS_PATHS[t] === path)
  if (tab) return { name: 'stats', tab, range }
  const rawPlayer = Number(params.get('spieler'))
  const rawPeriod = params.get('ab')
  return {
    name: 'games',
    ...(Number.isInteger(rawPlayer) && rawPlayer > 0 && { playerId: rawPlayer }),
    ...(isPeriod(rawPeriod) && { period: rawPeriod }),
  }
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
  return `#${STATS_PATHS[tab]}${rangeSuffix(range)}`
}

/** Link zur Detailseite eines Spielers; der Zeitraum bleibt erhalten. */
export function playerHref(playerId: number, range: RangeKey = DEFAULT_RANGE): string {
  return `#/players/${playerId}${rangeSuffix(range)}`
}

/** Link zur Spieleliste, optional nach Spieler gefiltert und ab einem Jahr oder Monat (YYYY bzw. YYYY-MM) statt ab den neuesten Spielen. */
export function gamesHref(playerId?: number, period?: Period): string {
  const params = new URLSearchParams()
  if (playerId !== undefined) params.set('spieler', String(playerId))
  if (period !== undefined) params.set('ab', period)
  const q = params.toString()
  return q ? `#/games?${q}` : '#/games'
}

function rangeSuffix(range: RangeKey): string {
  return range === DEFAULT_RANGE ? '' : `?zeitraum=${range}`
}

export function navigate(path: string) {
  window.location.hash = path
}
