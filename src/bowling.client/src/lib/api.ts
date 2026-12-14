import { rangeQuery, type DateRange } from './dateRange.ts'
import type { Game, Info, Player, PlayerFrameStats, PlayerStats, RecordBook, SaveGameRequest, ScoreHistoryEntry, Team, TeamStats } from './types.ts'

export class ApiError extends Error {
  readonly status: number
  readonly fieldErrors: Record<string, string[]>

  constructor(status: number, message: string, fieldErrors: Record<string, string[]> = {}) {
    super(message)
    this.status = status
    this.fieldErrors = fieldErrors
  }
}

async function request<T>(method: string, url: string, body?: unknown): Promise<T> {
  let response: Response
  try {
    response = await fetch(url, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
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
      throw new ApiError(response.status, firstError ?? problem.detail ?? problem.title ?? `Fehler ${response.status}`, errors)
    }
    throw new ApiError(response.status, `Fehler ${response.status}: ${response.statusText}`)
  }

  return data as T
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
  scoreHistory: (range: DateRange = {}) => request<ScoreHistoryEntry[]>('GET', `/api/stats/history${rangeQuery(range)}`),
  frameStats: (range: DateRange = {}) => request<PlayerFrameStats[]>('GET', `/api/stats/frames${rangeQuery(range)}`),
  teamStats: (range: DateRange = {}) => request<TeamStats[]>('GET', `/api/stats/teams${rangeQuery(range)}`),
  records: (range: DateRange = {}) => request<RecordBook>('GET', `/api/stats/records${rangeQuery(range)}`),
  players: {
    list: () => request<Player[]>('GET', '/api/players'),
    create: (name: string, teamId: number | null = null) => request<Player>('POST', '/api/players', { name, teamId }),
    update: (id: number, name: string, teamId: number | null) => request<Player>('PUT', `/api/players/${id}`, { name, teamId }),
    remove: (id: number) => request<void>('DELETE', `/api/players/${id}`),
  },
  teams: {
    list: () => request<Team[]>('GET', '/api/teams'),
    create: (name: string) => request<Team>('POST', '/api/teams', { name }),
    update: (id: number, name: string) => request<Team>('PUT', `/api/teams/${id}`, { name }),
    remove: (id: number) => request<void>('DELETE', `/api/teams/${id}`),
  },
  games: {
    list: (playerId?: number) => request<Game[]>('GET', playerId ? `/api/games?playerId=${playerId}` : '/api/games'),
    get: (id: number) => request<Game>('GET', `/api/games/${id}`),
    create: (game: SaveGameRequest) => request<Game>('POST', '/api/games', game),
    update: (id: number, game: SaveGameRequest) => request<Game>('PUT', `/api/games/${id}`, game),
    remove: (id: number) => request<void>('DELETE', `/api/games/${id}`),
  },
}
