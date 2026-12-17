import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DataChange } from './api.ts'

vi.mock('./api.ts', () => ({ clientId: 'own-tab', emitDataChanged: () => {}, onDataChanged: () => () => {} }))

const { getLiveStatus, LIVE_STALE_AFTER_MS, liveConnectionSuspect, startLiveUpdates } = await import('./liveUpdates.ts')

/** Nachgebildete EventSource: Tests lösen Ereignisse selbst aus. */
class FakeSource {
  readyState = 0
  closed = false
  onerror: ((e: Event) => void) | null = null
  private listeners = new Map<string, ((e: Event) => void)[]>()

  addEventListener(type: string, listener: (e: Event) => void) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener])
  }

  close() {
    this.closed = true
    this.readyState = 2
  }

  fire(type: string, data = 'null') {
    this.readyState = 1
    for (const listener of this.listeners.get(type) ?? []) listener({ data } as MessageEvent as Event)
  }

  fail(readyState: 0 | 2) {
    this.readyState = readyState
    this.onerror?.(new Event('error'))
  }
}

const change = (origin: string | null) =>
  JSON.stringify({ entity: 'game', action: 'updated', id: 7, updatedAtUtc: '2026-12-14T10:00:00', origin })

describe('startLiveUpdates', () => {
  let sources: FakeSource[]
  let emitted: DataChange[]
  let clock: number
  let stop: () => void

  beforeEach(() => {
    vi.useFakeTimers()
    sources = []
    emitted = []
    clock = 0
    stop = startLiveUpdates({
      createEventSource: () => {
        const source = new FakeSource()
        sources.push(source)
        return source
      },
      emit: (c) => emitted.push(c),
      now: () => clock,
      ownId: 'own-tab',
    })
  })

  afterEach(() => {
    stop()
    vi.useRealTimers()
  })

  it('reicht Änderungen anderer Geräte weiter, eigene nicht', () => {
    sources[0].fire('ready')
    expect(getLiveStatus()).toBe('live')

    sources[0].fire('change', change('other-tab'))
    sources[0].fire('change', change('own-tab'))
    sources[0].fire('change', change(null))
    sources[0].fire('change', 'kaputt')

    expect(emitted).toEqual([
      { source: 'remote', entity: 'game', action: 'updated', id: 7, updatedAtUtc: '2026-12-14T10:00:00', origin: 'other-tab' },
      { source: 'remote', entity: 'game', action: 'updated', id: 7, updatedAtUtc: '2026-12-14T10:00:00', origin: null },
    ])
  })

  it('meldet nach einer Unterbrechung einen Resync, beim ersten Verbinden nicht', () => {
    sources[0].fire('ready')
    expect(emitted).toEqual([])

    sources[0].fail(0) // Browser verbindet selbst neu
    expect(getLiveStatus()).toBe('connecting')
    sources[0].fire('ready')

    expect(emitted).toEqual([{ source: 'resync' }])
  })

  it('verbindet selbst neu, wenn der Browser aufgegeben hat', () => {
    sources[0].fire('ready')
    sources[0].fail(2)
    expect(getLiveStatus()).toBe('offline')

    vi.advanceTimersByTime(5_000)
    expect(sources).toHaveLength(2)
    sources[1].fire('ready')
    expect(emitted).toEqual([{ source: 'resync' }])
  })

  it('bleibt offline, solange neue Versuche scheitern (kein Flackern), bis die Verbindung wieder steht', () => {
    sources[0].fire('ready')
    const seen: string[] = []
    sources[0].fail(2)
    for (let i = 1; i <= 3; i++) {
      vi.advanceTimersByTime(5_000)
      seen.push(getLiveStatus())
      sources[i].fail(2) // Server weg: jeder Versuch scheitert gleich wieder
      seen.push(getLiveStatus())
    }
    vi.advanceTimersByTime(5_000)
    sources[4].fail(0) // auch wenn der Browser es selbst weiter versucht
    seen.push(getLiveStatus())
    expect(seen.every((s) => s === 'offline'), seen.join(', ')).toBe(true)

    sources[4].fire('ready')
    expect(getLiveStatus()).toBe('live')
    sources[4].fail(0)
    expect(getLiveStatus(), 'nach erfolgreichem Verbinden wieder normal').toBe('connecting')
  })

  it('verbindet neu, wenn die Pings ausbleiben', () => {
    sources[0].fire('ready')
    clock = LIVE_STALE_AFTER_MS - 1
    vi.advanceTimersByTime(10_000)
    expect(sources).toHaveLength(1)

    clock = LIVE_STALE_AFTER_MS + 1
    vi.advanceTimersByTime(10_000)
    expect(sources).toHaveLength(2)
    expect(sources[0].closed).toBe(true)
  })

  it('verbindet sofort neu, wenn eine Anfrage den Server nicht erreicht hat, und holt danach nach', () => {
    sources[0].fire('ready')
    liveConnectionSuspect()
    expect(sources).toHaveLength(2)
    expect(sources[0].closed).toBe(true)

    // Server wieder da: Nach dem erneuten Verbinden holen alle Seiten nach, was sie verpasst haben.
    sources[1].fire('ready')
    expect(emitted).toEqual([{ source: 'resync' }])
  })

  it('verbindet bei einem Verdacht nicht zusätzlich neu, solange schon ein Versuch läuft oder geplant ist', () => {
    liveConnectionSuspect() // noch beim ersten Verbinden
    expect(sources).toHaveLength(1)

    sources[0].fire('ready')
    sources[0].fail(2) // Verbindung verloren, neuer Versuch ist geplant
    liveConnectionSuspect()
    expect(sources).toHaveLength(1)
  })

  it('tut nach dem Beenden nichts mehr', () => {
    stop()
    liveConnectionSuspect()
    expect(sources).toHaveLength(1)
  })
})
