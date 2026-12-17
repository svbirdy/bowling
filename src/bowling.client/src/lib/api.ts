import createClient from 'openapi-typesafe-fetch'
import type { paths } from './api-schema'
import type { DateRange } from './dateRange.ts'
import type { GameMonth, SaveGameRequest, ScoreHistoryEntry, ScoreHistoryPage, ScoreHistoryWirePage, ServerChange } from './types.ts'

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

/**
 * Typisierter Client aus dem OpenAPI-Dokument des Servers (api-schema.d.ts): Pfade, Query-Parameter, Bodies und
 * Antworten prüft der Compiler. Die Adresse ist absolut, weil `new Request()` außerhalb des Browsers (Vitest) keine
 * relativen URLs kennt. `fetch` wird erst beim Aufruf gesucht, damit Tests es ersetzen können.
 */
const client = createClient<paths>({
  baseUrl: globalThis.location?.origin ?? 'http://localhost',
  headers: { 'X-Client-Id': clientId },
  fetch: (request) => globalThis.fetch(request),
})

client.use({
  // Nur wenn fetch selbst scheitert (kein Netz, Backend aus), nicht bei Fehlerantworten.
  onError: () => new ApiError(0, 'Der Server ist nicht erreichbar. Läuft das Backend?'),
})

/**
 * Wartet auf eine Anfrage des Clients und liefert ihre Daten. Eine Fehlerantwort wird zum {@link ApiError}: Text (409
 * bei doppelten Namen) als Meldung, ProblemDetails (400) mit der ersten Feldmeldung und allen Feldfehlern.
 */
async function send<T>(call: Promise<{ data?: T; error?: unknown; response: Response }>): Promise<T> {
  const { data, error, response } = await call
  if (response.ok) return data as T

  if (typeof error === 'string' && error) throw new ApiError(response.status, error)
  if (error && typeof error === 'object') {
    const problem = error as { title?: string; detail?: string; errors?: Record<string, string[]> }
    const errors = problem.errors ?? {}
    const firstError = Object.values(errors).flat()[0]
    throw new ApiError(response.status, firstError ?? problem.detail ?? problem.title ?? `Fehler ${response.status}`, errors, error)
  }
  throw new ApiError(response.status, `Fehler ${response.status}: ${response.statusText}`)
}

/** Zeitraum als Query-Parameter; eine leere Grenze fällt weg (offen). */
const rangeParams = ({ from, to }: DateRange) => ({ from: from || undefined, to: to || undefined })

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
  const current = { promise: send(client.GET('/api/games/months')), at: now }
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

export const api = {
  info: () => send(client.GET('/api/info')),
  // Statistik: optional auf einen Zeitraum (Spieldatum) beschränkt.
  stats: (range: DateRange = {}) => send(client.GET('/api/stats', { params: { query: rangeParams(range) } })),
  // Ergebnis-Historie seitenweise nach ganzen Spielen; `after` ist das next der vorigen Seite.
  scoreHistoryPage: (range: DateRange = {}, after?: string | null, games?: number) =>
    send(client.GET('/api/stats/history', { params: { query: { ...rangeParams(range), after: after ?? undefined, games } } })).then(expandHistoryPage),
  frameStats: (range: DateRange = {}) => send(client.GET('/api/stats/frames', { params: { query: rangeParams(range) } })),
  teamStats: (range: DateRange = {}) => send(client.GET('/api/stats/teams', { params: { query: rangeParams(range) } })),
  // Rekorde; die Meilenstein-Ereignisse lassen sich auf ein Spiel/einen Spieler und die neuesten N beschränken.
  records: (range: DateRange = {}, events: RecordEventFilter = {}) =>
    send(client.GET('/api/stats/records', { params: { query: { ...rangeParams(range), ...events } } })),
  players: {
    list: () => send(client.GET('/api/players')),
    create: (name: string, teamId: number | null = null) => send(client.POST('/api/players', { body: { name, teamId } })),
    // Umbenennen und Löschen ändern auch Auswertungen (Spielernamen in der Historie).
    update: (id: number, name: string, teamId: number | null) =>
      changing(send(client.PUT('/api/players/{id}', { params: { path: { id } }, body: { name, teamId } }))),
    remove: (id: number) => changing(send(client.DELETE('/api/players/{id}', { params: { path: { id } } }))),
  },
  teams: {
    list: () => send(client.GET('/api/teams')),
    create: (name: string) => send(client.POST('/api/teams', { body: { name } })),
    update: (id: number, name: string) => send(client.PUT('/api/teams/{id}', { params: { path: { id } }, body: { name } })),
    remove: (id: number) => send(client.DELETE('/api/teams/{id}', { params: { path: { id } } })),
  },
  games: {
    // Seitenweise nach Spieltagen; `before` ist das nextBefore der vorigen Seite.
    page: ({ before, ...options }: { playerId?: number; before?: string | null; days?: number } = {}) =>
      send(client.GET('/api/games', { params: { query: { ...options, before: before ?? undefined } } })),
    // Monate mit Spielen, der neueste zuerst
    months: (playerId?: number) =>
      playerId === undefined ? sharedMonths() : send(client.GET('/api/games/months', { params: { query: { playerId } } })),
    running: (playerId?: number) => send(client.GET('/api/games/running', { params: { query: { playerId } } })),
    suggestions: (excludeGameId?: number) => send(client.GET('/api/games/suggestions', { params: { query: { excludeGameId } } })),
    get: (id: number) => send(client.GET('/api/games/{id}', { params: { path: { id } } })),
    create: (game: SaveGameRequest) => changing(send(client.POST('/api/games', { body: game }))),
    update: (id: number, game: SaveGameRequest) =>
      changing(send(client.PUT('/api/games/{id}', { params: { path: { id } }, body: game }))),
    remove: (id: number) => changing(send(client.DELETE('/api/games/{id}', { params: { path: { id } } }))),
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
