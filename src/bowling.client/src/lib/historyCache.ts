import { api, onDataChanged } from './api.ts'
import type { DateRange } from './dateRange.ts'
import type { ScoreHistoryEntry } from './types.ts'

/**
 * So lange gilt eine geladene Historie als aktuell. Danach wird sie noch angezeigt, aber im Hintergrund neu geladen –
 * andere Geräte im Netz können inzwischen Spiele erfasst haben.
 */
export const HISTORY_MAX_AGE_MS = 60_000

/** Höchstens so viele Zeiträume bleiben gespeichert; der zuerst geladene fällt zuerst heraus. */
export const HISTORY_MAX_ENTRIES = 8

/**
 * Spiele je Seite (Höchstwert des Servers, MaxHistoryPageGames): Über 20 Jahre sind das 16 statt 62 Anfragen
 * nacheinander, jede mit einer Rundreise im Netz. Für den Fortschritt reichen Seiten dieser Größe.
 */
export const HISTORY_PAGE_GAMES = 2000

/**
 * So viele Jahre werden gleichzeitig geladen. Browser öffnen je Server höchstens sechs Verbindungen, eine davon belegt
 * der Ereignisstrom (Live-Updates); der Rest bleibt für andere Anfragen der Seite.
 */
export const HISTORY_PARALLEL = 4

/**
 * Teilzeiträume zum gleichzeitigen Laden: je Kalenderjahr mit Spielen eines, auf den Zeitraum zugeschnitten. Bei
 * höchstens einem Jahr bleibt es beim ganzen Zeitraum.
 */
export function yearChunks(range: DateRange, months: { month: string }[]): DateRange[] {
  const years = [...new Set(months.map((m) => Number(m.month.slice(0, 4))))]
    .filter((y) => (!range.from || `${y}-12-31` >= range.from) && (!range.to || `${y}-01-01` <= range.to))
    .sort((a, b) => a - b)
  if (years.length <= 1) return [range]
  return years.map((y) => ({
    from: range.from && range.from > `${y}-01-01` ? range.from : `${y}-01-01`,
    to: range.to && range.to < `${y}-12-31` ? range.to : `${y}-12-31`,
  }))
}

/** Lädt einen Zeitraum Seite für Seite; onPage erhält die Zahl der Ergebnisse jeder Seite. */
async function loadRange(range: DateRange, onPage: (count: number) => void): Promise<ScoreHistoryEntry[]> {
  const items: ScoreHistoryEntry[] = []
  let after: string | null = null
  do {
    const page = await api.scoreHistoryPage(range, after, HISTORY_PAGE_GAMES)
    items.push(...page.items)
    after = page.next
    onPage(page.items.length)
  } while (after !== null)
  return items
}

/** Führt die Aufgaben mit höchstens `limit` gleichzeitig aus; die Ergebnisse in der Reihenfolge der Aufgaben. */
async function runLimited<T>(tasks: (() => Promise<T>)[], limit: number): Promise<T[]> {
  const results = new Array<T>(tasks.length)
  let next = 0
  const worker = async () => {
    while (next < tasks.length) {
      const i = next++
      results[i] = await tasks[i]()
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, tasks.length) }, worker))
  return results
}

export interface CachedHistory {
  data: ScoreHistoryEntry[]
  fetchedAt: number
}

interface Pending {
  promise: Promise<ScoreHistoryEntry[]>
  loaded: number
  listeners: Set<(loaded: number) => void>
}

const cache = new Map<string, CachedHistory>()
const pending = new Map<string, Pending>()

export const historyKey = (range: DateRange = {}) => `${range.from ?? ''}|${range.to ?? ''}`

/** Gespeicherte Historie für den Zeitraum (auch wenn sie nicht mehr aktuell ist). */
export function peekHistory(range: DateRange = {}): CachedHistory | undefined {
  return cache.get(historyKey(range))
}

export const isFresh = (entry: CachedHistory, now = Date.now()) => now - entry.fetchedAt < HISTORY_MAX_AGE_MS

/**
 * Lädt die vollständige Historie des Zeitraums: über mehrere Jahre Jahr für Jahr gleichzeitig (je Jahr Seite für Seite),
 * chronologisch zusammengesetzt. Läuft für denselben Zeitraum schon eine Anfrage, wird sie mitbenutzt. `onProgress`
 * meldet die bisher geladenen Ergebnisse; mit `unsubscribe` abmelden.
 */
export function fetchHistory(
  range: DateRange = {},
  onProgress?: (loaded: number) => void,
): { promise: Promise<ScoreHistoryEntry[]>; unsubscribe: () => void } {
  const key = historyKey(range)
  let job = pending.get(key)
  if (!job) {
    const current: Pending = { promise: Promise.resolve([]), loaded: 0, listeners: new Set() }
    current.promise = (async () => {
      try {
        // Jahre mit Spielen; ohne diese Angabe (Fehler) wie früher alles am Stück.
        const months = await api.games.months().catch(() => [])
        const chunks = yearChunks(range, months)
        const onPage = (count: number) => {
          current.loaded += count
          for (const listener of current.listeners) listener(current.loaded)
        }
        const parts = await runLimited(
          chunks.map((chunk) => () => loadRange(chunk, onPage)),
          HISTORY_PARALLEL,
        )
        const items = parts.length === 1 ? parts[0] : parts.flat()
        // Nur speichern, wenn die Anfrage nicht inzwischen verworfen wurde
        if (pending.get(key) === current) store(key, items)
        return items
      } finally {
        if (pending.get(key) === current) pending.delete(key)
      }
    })()
    pending.set(key, current)
    job = current
  }

  const listeners = job.listeners
  if (onProgress) {
    listeners.add(onProgress)
    if (job.loaded > 0) onProgress(job.loaded)
  }
  return { promise: job.promise, unsubscribe: () => onProgress && listeners.delete(onProgress) }
}

/** Verwirft die Historie eines Zeitraums oder – ohne Angabe – alle. Laufende Anfragen werden nicht mehr gespeichert. */
export function invalidateHistory(range?: DateRange) {
  if (range) {
    cache.delete(historyKey(range))
    pending.delete(historyKey(range))
    return
  }
  cache.clear()
  pending.clear()
}

function store(key: string, data: ScoreHistoryEntry[]) {
  cache.delete(key) // neu einfügen: die Map-Reihenfolge ist die Ladereihenfolge
  cache.set(key, { data, fetchedAt: Date.now() })
  while (cache.size > HISTORY_MAX_ENTRIES) cache.delete(cache.keys().next().value!)
}

// Änderungen an Spielen oder Spielern, eigene wie die anderer Geräte, machen jede gespeicherte Historie ungültig.
// Teams kommen in der Historie nicht vor, Würfe in laufenden Spielen auch nicht.
onDataChanged((change) => {
  if (change?.source === 'remote' && (change.entity === 'team' || !change.affectsResults)) return
  invalidateHistory()
})
