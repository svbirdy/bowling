import { useSyncExternalStore } from 'react'
import { DEFAULT_RANGE, isRangeKey, type RangeKey } from './dateRange.ts'
import { isPeriod, type Period } from './gameMonths.ts'

export type StatsTab = 'overview' | 'evenings' | 'attendance' | 'frames' | 'teams' | 'profile' | 'records' | 'duels' | 'handicap'

/** Pfad je Statistik-Reiter */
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

/** Team im Filter der Anwesenheit: Id oder Spieler ohne Team */
export type TeamFilter = number | 'none'

/** Zusätze des Reiters Anwesenheit in der URL (?jahr=2024&team=3 bzw. team=ohne) */
export interface AttendanceParams {
  /** gezeigtes Jahr (YYYY); ohne die neuesten Abende */
  year?: string
  /** nur die Mitglieder dieses Teams; ohne alle Spieler */
  team?: TeamFilter
}

export type Route =
  | { name: 'games'; playerId?: number; period?: Period }
  | { name: 'new-game' }
  | { name: 'game'; id: number }
  | { name: 'players' }
  | { name: 'teams' }
  | { name: 'player'; id: number; range: RangeKey }
  | ({ name: 'stats'; tab: StatsTab; range: RangeKey } & AttendanceParams)

/**
 * Seite zu einer Adresse (Pfad und Query, etwa „/players/3?zeitraum=2019“). Ein abschließender Schrägstrich zählt
 * nicht; ein führendes # (alte Adressen) wird übergangen.
 */
export function parseRoute(url: string): Route {
  const [rawPath, query = ''] = url.replace(/^#/, '').split('?')
  const path = rawPath.replace(/(.)\/+$/, '$1') || '/'
  const game = /^\/games\/(\d+)$/.exec(path)
  if (game) return { name: 'game', id: Number(game[1]) }
  if (path === '/games/new') return { name: 'new-game' }
  if (path === '/players') return { name: 'players' }
  if (path === '/teams') return { name: 'teams' }
  const params = new URLSearchParams(query)
  const rawRange = params.get('zeitraum')
  const range = isRangeKey(rawRange) ? rawRange : DEFAULT_RANGE
  const player = /^\/players\/(\d+)$/.exec(path)
  if (player) return { name: 'player', id: Number(player[1]), range }
  const tab = (Object.keys(STATS_PATHS) as StatsTab[]).find((t) => STATS_PATHS[t] === path)
  if (tab) return { name: 'stats', tab, range, ...(tab === 'attendance' && parseAttendanceParams(params)) }
  const rawPlayer = Number(params.get('spieler'))
  const rawPeriod = params.get('ab')
  return {
    name: 'games',
    ...(Number.isInteger(rawPlayer) && rawPlayer > 0 && { playerId: rawPlayer }),
    ...(isPeriod(rawPeriod) && { period: rawPeriod }),
  }
}

/** Meldet Seitenwechsel innerhalb der App (pushState löst selbst kein Ereignis aus). */
const NAVIGATE_EVENT = 'bowling:navigate'

function subscribe(onChange: () => void) {
  window.addEventListener('popstate', onChange)
  window.addEventListener(NAVIGATE_EVENT, onChange)
  return () => {
    window.removeEventListener('popstate', onChange)
    window.removeEventListener(NAVIGATE_EVENT, onChange)
  }
}

const currentUrl = () => window.location.pathname + window.location.search

export function useRoute(): Route {
  const url = useSyncExternalStore(subscribe, currentUrl)
  return parseRoute(url)
}

/**
 * Link zu einem Statistik-Reiter; der Zeitraum bleibt erhalten (Standard wird weggelassen). attendance gilt nur im
 * Reiter Anwesenheit (Jahr und Team).
 */
export function statsHref(tab: StatsTab, range: RangeKey, attendance: AttendanceParams = {}): string {
  const params = new URLSearchParams()
  if (range !== DEFAULT_RANGE) params.set('zeitraum', range)
  if (tab === 'attendance') {
    if (attendance.year !== undefined) params.set('jahr', attendance.year)
    if (attendance.team !== undefined) params.set('team', attendance.team === 'none' ? 'ohne' : String(attendance.team))
  }
  const q = params.toString()
  return q ? `${STATS_PATHS[tab]}?${q}` : STATS_PATHS[tab]
}

function parseAttendanceParams(params: URLSearchParams): AttendanceParams {
  const year = params.get('jahr')
  const team = params.get('team')
  return {
    ...(year && /^\d{4}$/.test(year) && { year }),
    ...(team === 'ohne' && { team: 'none' as const }),
    ...(team && /^[1-9]\d*$/.test(team) && { team: Number(team) }),
  }
}

/** Link zur Detailseite eines Spielers; der Zeitraum bleibt erhalten. */
export function playerHref(playerId: number, range: RangeKey = DEFAULT_RANGE): string {
  return `/players/${playerId}${rangeSuffix(range)}`
}

/** Link zur Spieleliste, optional nach Spieler gefiltert und ab einem Jahr oder Monat (YYYY bzw. YYYY-MM) statt ab den neuesten Spielen. */
export function gamesHref(playerId?: number, period?: Period): string {
  const params = new URLSearchParams()
  if (playerId !== undefined) params.set('spieler', String(playerId))
  if (period !== undefined) params.set('ab', period)
  const q = params.toString()
  return q ? `/games?${q}` : '/games'
}

function rangeSuffix(range: RangeKey): string {
  return range === DEFAULT_RANGE ? '' : `?zeitraum=${range}`
}

/**
 * Wechselt innerhalb der App zu einer Adresse, ohne die Seite neu zu laden (Zwischenspeicher und Live-Verbindung
 * bleiben). Eine andere Seite beginnt oben; ändert sich nur die Query (etwa der Zeitraum), bleibt die Position.
 */
export function navigate(url: string) {
  if (url === currentUrl()) return
  const samePage = url.split('?')[0] === window.location.pathname
  window.history.pushState(null, '', url)
  window.dispatchEvent(new Event(NAVIGATE_EVENT))
  if (!samePage) window.scrollTo(0, 0)
}

/**
 * Alte Adressen mit # (`/#/players/3`) auf die neue Form (`/players/3`) umstellen, damit Lesezeichen gültig bleiben.
 * Beim Start einmal aufrufen.
 */
export function upgradeHashUrl() {
  const hash = window.location.hash
  if (hash.startsWith('#/')) window.history.replaceState(null, '', hash.slice(1))
}

/**
 * Klicks auf Links innerhalb der App abfangen und ohne Neuladen wechseln. Strg-, Umschalt-, Alt- und Mittelklick
 * (neuer Tab oder neues Fenster), Links mit target oder download sowie /api bleiben dem Browser überlassen.
 */
export function interceptLinks(root: Document = document) {
  root.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    const link = (e.target as Element | null)?.closest?.('a')
    if (!link || (link.target && link.target !== '_self') || link.hasAttribute('download')) return
    const url = new URL(link.href, window.location.href)
    if (url.origin !== window.location.origin || url.pathname.startsWith('/api/')) return
    // Reiner Sprung innerhalb der Seite (#abschnitt): dem Browser überlassen
    if (url.pathname === window.location.pathname && url.search === window.location.search && url.hash) return
    e.preventDefault()
    navigate(url.pathname + url.search)
  })
}
