import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react'
import { clientId, emitDataChanged, onDataChanged, type DataChange } from './api.ts'
import type { ServerChange } from './types.ts'

/** Der Server schickt alle 20 s ein `ping`. Bleibt so lange alles still, gilt die Verbindung als tot. */
export const LIVE_STALE_AFTER_MS = 50_000
const WATCHDOG_INTERVAL_MS = 10_000
/**
 * Hat der Browser aufgegeben (z. B. Server gestoppt), wird nach dieser Pause selbst neu verbunden. In der Entwicklung
 * kürzer, damit die Seite nach einem Neustart von dotnet watch gleich wieder aktuell ist.
 */
const RECONNECT_DELAY_MS = import.meta.env.DEV ? 1_000 : 5_000

export type LiveStatus = 'connecting' | 'live' | 'offline'

/** Der Teil von EventSource, der hier gebraucht wird (in Tests nachgebildet). */
interface EventSourceLike {
  readonly readyState: number
  onerror: ((e: Event) => void) | null
  addEventListener(type: string, listener: (e: Event) => void): void
  close(): void
}

export interface LiveUpdateOptions {
  url?: string
  createEventSource?: (url: string) => EventSourceLike
  emit?: (change: DataChange) => void
  now?: () => number
  ownId?: string
}

let status: LiveStatus = 'offline'
const statusListeners = new Set<() => void>()

function setStatus(next: LiveStatus) {
  if (next === status) return
  status = next
  for (const listener of statusListeners) listener()
}

export const getLiveStatus = () => status

/** Baut die laufende Live-Verbindung neu auf (gesetzt von startLiveUpdates). */
let reconnect: (() => void) | null = null

/**
 * Eine Anfrage hat den Server nicht erreicht: Dann ist vermutlich auch die Live-Verbindung tot, ohne dass der Browser es
 * merkt (ein Proxy dazwischen hält sie offen). Statt bis zu LIVE_STALE_AFTER_MS auf den Wächter zu warten, gleich neu
 * verbinden. Ist der Server wieder da, folgt ein `resync`, und alle Seiten holen nach, was sie verpasst haben.
 */
export function liveConnectionSuspect() {
  reconnect?.()
}

/** Verbindungsstatus der Live-Updates für die Oberfläche. */
export function useLiveStatus(): LiveStatus {
  return useSyncExternalStore(
    (listener) => {
      statusListeners.add(listener)
      return () => statusListeners.delete(listener)
    },
    getLiveStatus,
  )
}

/** Ruft `listener` bei jeder Änderung auf, solange die Komponente angezeigt wird (immer mit der aktuellen Fassung). */
export function useDataChanges(listener: (change: DataChange) => void) {
  const current = useRef(listener)
  useLayoutEffect(() => {
    current.current = listener
  })
  useEffect(() => onDataChanged((change) => current.current(change)), [])
}

/** Änderungen anderer Geräte, nach denen Auswertungen neu geladen werden sollten (oder: Verbindung war unterbrochen). */
export const changesResults = (change: DataChange) =>
  change.source === 'resync' || (change.source === 'remote' && change.affectsResults)

/**
 * Verbindet sich mit /api/events und reicht Änderungen anderer Geräte an `onDataChanged` weiter. Eigene Änderungen
 * (gleiche Tab-Kennung) werden übersprungen; die meldet `api.ts` schon selbst. War die Verbindung unterbrochen,
 * folgt nach dem Wiederverbinden ein `resync`. Liefert eine Funktion zum Beenden.
 */
export function startLiveUpdates(options: LiveUpdateOptions = {}): () => void {
  const {
    url = '/api/events',
    createEventSource = (u) => new EventSource(u),
    emit = emitDataChanged,
    now = Date.now,
    ownId = clientId,
  } = options

  let source: EventSourceLike | null = null
  let lastMessage = now()
  let connectedBefore = false
  let reconnectTimer: ReturnType<typeof setTimeout> | undefined
  let stopped = false
  /**
   * Seit dem letzten Fehlschlag noch nicht wieder verbunden. Solange bleibt der Status „offline“: Ist der Server weg,
   * scheitert jeder neue Versuch sofort, und ein kurzes „Verbinde …“ dazwischen ließe das Abzeichen flackern.
   */
  let failed = false

  const connect = () => {
    clearTimeout(reconnectTimer)
    source?.close()
    if (!failed) setStatus('connecting')
    lastMessage = now()
    const current = createEventSource(url)
    source = current

    current.addEventListener('ready', () => {
      lastMessage = now()
      failed = false
      setStatus('live')
      if (connectedBefore) emit({ source: 'resync' })
      connectedBefore = true
    })
    current.addEventListener('ping', () => {
      lastMessage = now()
    })
    current.addEventListener('change', (event) => {
      lastMessage = now()
      const change = parseChange((event as MessageEvent).data)
      if (change && change.origin !== ownId) emit({ source: 'remote', ...change })
    })
    current.onerror = () => {
      if (stopped || source !== current) return
      // CONNECTING: Der Browser verbindet sich selbst neu. CLOSED: Er hat aufgegeben, also selbst neu verbinden.
      if (current.readyState === 2) {
        failed = true
        setStatus('offline')
        clearTimeout(reconnectTimer)
        reconnectTimer = setTimeout(connect, RECONNECT_DELAY_MS)
      } else if (!failed) {
        setStatus('connecting')
      }
    }
  }

  // Handys halten im Hintergrund Verbindungen an, ohne sie sauber zu schließen. Bleibt der Ping aus, neu verbinden.
  const checkAlive = () => {
    if (!stopped && now() - lastMessage > LIVE_STALE_AFTER_MS) connect()
  }
  const watchdog = setInterval(checkAlive, WATCHDOG_INTERVAL_MS)
  const onVisible = () => document.visibilityState === 'visible' && checkAlive()
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisible)

  connect()
  reconnect = () => {
    if (stopped || status === 'connecting') return
    // Gilt die Verbindung gerade als verloren, läuft schon ein Versuch nach RECONNECT_DELAY_MS.
    if (failed) return
    connect()
  }

  return () => {
    reconnect = null
    stopped = true
    clearInterval(watchdog)
    clearTimeout(reconnectTimer)
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisible)
    source?.close()
    source = null
    setStatus('offline')
  }
}

function parseChange(data: unknown): ServerChange | null {
  if (typeof data !== 'string') return null
  try {
    const value = JSON.parse(data) as Partial<ServerChange> | null
    return value && typeof value.entity === 'string' && typeof value.id === 'number' ? (value as ServerChange) : null
  } catch {
    return null
  }
}
