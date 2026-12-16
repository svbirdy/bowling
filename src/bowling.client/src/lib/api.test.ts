import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api, emitDataChanged, expandHistoryPage, MONTHS_REUSE_MS } from './api.ts'

describe('expandHistoryPage', () => {
  it('macht aus der kompakten Seite einzelne Ergebnisse in derselben Reihenfolge', () => {
    const page = expandHistoryPage({
      players: { '1': 'Anna', '2': 'Bert' },
      games: [
        { gameId: 7, playedOn: '2026-01-02', scores: [1, 150, 2, 170] },
        { gameId: 9, playedOn: '2026-01-09', scores: [2, 120] },
      ],
      next: '2026-01-09_9',
    })

    expect(page).toEqual({
      items: [
        { gameId: 7, playedOn: '2026-01-02', playerId: 1, playerName: 'Anna', score: 150 },
        { gameId: 7, playedOn: '2026-01-02', playerId: 2, playerName: 'Bert', score: 170 },
        { gameId: 9, playedOn: '2026-01-09', playerId: 2, playerName: 'Bert', score: 120 },
      ],
      next: '2026-01-09_9',
    })
  })
})

describe('api.games.months', () => {
  const fetchMock = vi.fn<typeof fetch>()

  beforeEach(() => {
    vi.useFakeTimers()
    fetchMock.mockReset()
    fetchMock.mockImplementation(() => Promise.resolve(new Response(JSON.stringify([{ month: '2026-01', days: 1, games: 2 }]))))
    vi.stubGlobal('fetch', fetchMock)
    emitDataChanged({ source: 'local' }) // keine Übersicht aus einem anderen Test
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('nutzt die Übersicht aller Spieler kurz mit, bis sie zu alt ist', async () => {
    const first = await api.games.months()
    expect(await api.games.months()).toBe(first)
    expect(fetchMock).toHaveBeenCalledTimes(1)

    vi.advanceTimersByTime(MONTHS_REUSE_MS)
    await api.games.months()
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('lädt nach einer Änderung neu und je Spieler immer', async () => {
    await api.games.months()
    emitDataChanged({ source: 'local' })
    await api.games.months()
    await api.games.months(3)
    await api.games.months(3)
    expect(fetchMock).toHaveBeenCalledTimes(4)
  })

  it('behält keinen Fehler', async () => {
    fetchMock.mockRejectedValueOnce(new Error('offline'))
    await expect(api.games.months()).rejects.toThrow()
    await expect(api.games.months()).resolves.toHaveLength(1)
  })
})
