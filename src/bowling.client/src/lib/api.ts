import { rangeQuery, type DateRange } from './dateRange.ts'
import type { Game, GameMonth, GamePage,GameSuggestions, ScoreHistoryEntry, ScoreHistoryPage, ScoreHistoryWirePage, Info, Player, PlayerFrameStatsWithScores, PlayerStats, RecordBook, RunningGame, SaveGameRequest, ServerChange, Team, TeamStats } from './types.ts'

export class ApiError extends Error {
  readonly status: number
  readonly fieldErrors: Record<string, string[]>
  /** Antwort des Servers, z. B. bei 409 das aktuelle Spiel */
  readonly body: unknown

  constructor(status: number, message: string, fieldErrors: Record<string, string[]> = {}, body?: unknown) {
    super(message)
    this.status = status
    this.fieldErrors = fieldErrors
    this.body = body
  }
}

/**
 * Kennung dieses Browser-Tabs. Der Server gibt sie bei Änderungen als Ursprung weiter, damit der Tab seine eigenen
 * Änderungen im Ereignisstrom erkennt.
 */
export const clientId = globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`

async function request<T>(method: string, url: string, body?: unknown): Promise<T> {
  let response: Response
  try {
    response = await fetch(url, {
      method,
      headers: body === undefined ? { 'X-Client-Id': clientId } : { 'X-Client-Id': clientId, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new ApiError(0, 'Der Server ist nicht erreichbar. Läuft das Backend?')
  }

  if (response.status === 204) return undefined as T

  const text = await response.text()
  const data: unknown = text ? safeJson(text) : undefined

  if (!response.ok) {
    if (typeof data === 'string') throw new ApiError(response.status, data)
    if (data && typeof data === 'object') {
      const problem = data as { title?: string; detail?: string; errors?: Record<string, string[]> }
      const errors = problem.errors ?? {}
      const firstError = Object.values(errors).flat()[0]
      throw new ApiError(response.status, firstError ?? problem.detail ?? problem.title ?? `Fehler ${response.status}`, errors, data)
    }
    throw new ApiError(response.status, `Fehler ${response.status}: ${response.statusText}`)
  }

  return data as T
}

/** Die kompakte Seite der Historie als einzelne Ergebnisse (in derselben Reihenfolge). */
export function expandHistoryPage(page: ScoreHistoryWirePage): ScoreHistoryPage {
  const items: ScoreHistoryEntry[] = []
  for (const { gameId, playedOn, scores } of page.games) {
    for (let i = 0; i < scores.length; i += 2) {
      items.push({ gameId, playedOn, playerId: scores[i], playerName: page.players[scores[i]] ?? '', score: scores[i + 1] })
    }
  }
  return { items, next: page.next }
}

/**
 * So lange reicht eine Monatsübersicht (aller Spieler) für weitere Aufrufe: Beim Öffnen einer Statistikseite fragen
 * Zeitraumwahl und Historie (zum Aufteilen) beide danach, sonst nacheinander. Jede Änderung verwirft sie.
 */
export const MONTHS_REUSE_MS = 5000

let recentMonths: { promise: Promise<GameMonth[]>; at: number } | null = null

function sharedMonths(): Promise<GameMonth[]> {
  const now = Date.now()
  if (recentMonths && now - recentMonths.at < MONTHS_REUSE_MS) return recentMonths.promise
  const current = { promise: request<GameMonth[]>('GET', '/api/games/months'), at: now }
  recentMonths = current
  current.promise.catch(() => {
    if (recentMonths === current) recentMonths = null
  })
  return current.promise
}

export interface RecordEventFilter {
  gameId?: number
  playerId?: number
  /** nur die neuesten N Ereignisse */
  events?: number
}

/** Baut einen Query-String; leere Werte (undefined, null, '') werden weggelassen. */
export function query(params: Record<string, string | number | null | undefined>): string {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') search.set(key, String(value))
  }
  const q = search.toString()
  return q ? `?${q}` : ''
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}

export const api = {
  info: () => request<Info>('GET', '/api/info'),
  // Statistik: optional auf einen Zeitraum (Spieldatum) beschränkt.
  stats: (range: DateRange = {}) => request<PlayerStats[]>('GET', `/api/stats${rangeQuery(range)}`),
  // Ergebnis-Historie seitenweise nach ganzen Spielen; `after` ist das next der vorigen Seite.
  scoreHistoryPage: (range: DateRange = {}, after?: string | null, games?: number) =>
    request<ScoreHistoryWirePage>('GET', `/api/stats/history${query({ ...range, after, games })}`).then(expandHistoryPage),
  frameStats: (range: DateRange = {}) => request<PlayerFrameStatsWithScores[]>('GET', `/api/stats/frames${rangeQuery(range)}`),
  teamStats: (range: DateRange = {}) => request<TeamStats[]>('GET', `/api/stats/teams${rangeQuery(range)}`),
  // Rekorde; die Meilenstein-Ereignisse lassen sich auf ein Spiel/einen Spieler und die neuesten N beschränken.
  records: (range: DateRange = {}, events: RecordEventFilter = {}) =>
    request<RecordBook>('GET', `/api/stats/records${query({ ...range, ...events })}`),
  players: {
    list: () => request<Player[]>('GET', '/api/players'),
    create: (name: string, teamId: number | null = null) => request<Player>('POST', '/api/players', { name, teamId }),
    // Umbenennen und Löschen ändern auch Auswertungen (Spielernamen in der Historie).
    update: (id: number, name: string, teamId: number | null) =>
      changing(request<Player>('PUT', `/api/players/${id}`, { name, teamId })),
    remove: (id: number) => changing(request<void>('DELETE', `/api/players/${id}`)),
  },
  teams: {
    list: () => request<Team[]>('GET', '/api/teams'),
    create: (name: string) => request<Team>('POST', '/api/teams', { name }),
    update: (id: number, name: string) => request<Team>('PUT', `/api/teams/${id}`, { name }),
    remove: (id: number) => request<void>('DELETE', `/api/teams/${id}`),
  },
  games: {
    // Seitenweise nach Spieltagen; `before` ist das nextBefore der vorigen Seite.
    page: (options: { playerId?: number; before?: string | null; days?: number } = {}) =>
      request<GamePage>('GET', `/api/games${query(options)}`),
    // Monate mit Spielen, der neueste zuerst
    months: (playerId?: number) => (playerId === undefined ? sharedMonths() : request<GameMonth[]>('GET', `/api/games/months${query({ playerId })}`)),
    running: (playerId?: number) => request<RunningGame[]>('GET', `/api/games/running${query({ playerId })}`),
    suggestions: (excludeGameId?: number) => request<GameSuggestions>('GET', `/api/games/suggestions${query({ excludeGameId })}`),
    get: (id: number) => request<Game>('GET', `/api/games/${id}`),
    create: (game: SaveGameRequest) => changing(request<Game>('POST', '/api/games', game)),
    update: (id: number, game: SaveGameRequest) => changing(request<Game>('PUT', `/api/games/${id}`, game)),
    remove: (id: number) => changing(request<void>('DELETE', `/api/games/${id}`)),
  },
}

/**
 * Woher eine Änderung kommt:
 * - `local`: dieser Tab hat gespeichert
 * - `remote`: ein anderes Gerät oder ein anderer Tab (über /api/events)
 * - `resync`: Die Verbindung war unterbrochen. Es kann sich beliebig viel geändert haben.
 */
export type DataChange = { source: 'local' } | ({ source: 'remote' } & ServerChange) | { source: 'resync' }

const dataChangedListeners = new Set<(change: DataChange) => void>()

/**
 * Meldet Änderungen an Spielen, Spielern oder Teams (z. B. um zwischengespeicherte Auswertungen zu verwerfen), aus
 * diesem Tab und von anderen Geräten. Liefert eine Funktion zum Abmelden.
 */
export function onDataChanged(listener: (change: DataChange) => void): () => void {
  dataChangedListeners.add(listener)
  return () => dataChangedListeners.delete(listener)
}

export function emitDataChanged(change: DataChange) {
  recentMonths = null
  for (const listener of dataChangedListeners) listener(change)
}

/** Benachrichtigt nach einer erfolgreichen Änderung alle Interessenten. */
async function changing<T>(result: Promise<T>): Promise<T> {
  const value = await result
  emitDataChanged({ source: 'local' })
  return value
}
