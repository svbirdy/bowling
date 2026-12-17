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

describe('Fehlerantworten', () => {
  const fetchMock = vi.fn<typeof fetch>()

  beforeEach(() => {
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => vi.unstubAllGlobals())

  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

  it('meldet bei 400 die erste Feldmeldung und behält alle Feldfehler', async () => {
    fetchMock.mockResolvedValueOnce(json(400, { title: 'One or more validation errors occurred.', errors: { name: ['Bitte einen Namen angeben.'] } }))
    await expect(api.players.create('')).rejects.toMatchObject({
      status: 400,
      message: 'Bitte einen Namen angeben.',
      fieldErrors: { name: ['Bitte einen Namen angeben.'] },
    })
  })

  it('nimmt bei 409 den Text des Servers als Meldung und das aktuelle Spiel als Body', async () => {
    fetchMock.mockResolvedValueOnce(json(409, 'Ein Spieler namens „Anna“ existiert bereits.'))
    await expect(api.players.create('Anna')).rejects.toMatchObject({ status: 409, message: 'Ein Spieler namens „Anna“ existiert bereits.' })

    const current = { id: 7, playedOn: '2026-01-02', entries: [] }
    fetchMock.mockResolvedValueOnce(json(409, current))
    await expect(api.games.update(7, { playedOn: '2026-01-02', location: null, notes: null, entries: [] })).rejects.toMatchObject({ status: 409, body: current })
  })

  it('meldet einen nicht erreichbaren Server und eine leere Fehlerantwort verständlich', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    await expect(api.players.list()).rejects.toMatchObject({ status: 0, message: 'Der Server ist nicht erreichbar. Läuft das Backend?' })

    fetchMock.mockResolvedValueOnce(new Response(null, { status: 404, statusText: 'Not Found' }))
    await expect(api.games.get(1)).rejects.toMatchObject({ status: 404, message: 'Fehler 404: Not Found' })
  })

  it('schickt die Tab-Kennung mit und lässt leere Parameter weg', async () => {
    fetchMock.mockResolvedValueOnce(json(200, []))
    await api.stats({ from: '2026-01-01', to: '' })
    const request = fetchMock.mock.calls[0][0] as Request
    expect(new URL(request.url).pathname + new URL(request.url).search).toBe('/api/stats?from=2026-01-01')
    expect(request.headers.get('X-Client-Id')).toBeTruthy()
  })
})
