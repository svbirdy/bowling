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
 * Lädt die vollständige Historie des Zeitraums Seite für Seite. Läuft für denselben Zeitraum schon eine Anfrage,
 * wird sie mitbenutzt. `onProgress` meldet die bisher geladenen Ergebnisse; mit `unsubscribe` abmelden.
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
        const items: ScoreHistoryEntry[] = []
        let after: string | null = null
        do {
          const page = await api.scoreHistoryPage(range, after, HISTORY_PAGE_GAMES)
          items.push(...page.items)
          after = page.next
          if (after !== null) {
            current.loaded = items.length
            for (const listener of current.listeners) listener(items.length)
          }
        } while (after !== null)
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
