import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ScoreHistoryEntry, ScoreHistoryPage } from './types.ts'

// Der Server wird nachgebildet: zwei Seiten je Zeitraum, jede Anfrage wird mitgezählt.
const scoreHistoryPage = vi.fn<(range: { from?: string; to?: string }, after?: string | null, games?: number) => Promise<ScoreHistoryPage>>()
const changeListeners: (() => void)[] = []
vi.mock('./api.ts', () => ({
  api: {
    scoreHistoryPage: (range: { from?: string; to?: string }, after?: string | null, games?: number) => scoreHistoryPage(range, after, games),
  },
  onDataChanged: (listener: () => void) => changeListeners.push(listener),
}))

const { fetchHistory, HISTORY_MAX_AGE_MS, HISTORY_MAX_ENTRIES, HISTORY_PAGE_GAMES, invalidateHistory, isFresh, peekHistory } = await import(
  './historyCache.ts'
)

const entry = (gameId: number): ScoreHistoryEntry => ({ gameId, playedOn: '2026-01-01', playerId: 1, playerName: 'Anna', score: gameId })

function twoPages(range: { from?: string }, after?: string | null): Promise<ScoreHistoryPage> {
  const offset = range.from ? 100 : 0
  return Promise.resolve(after ? { items: [entry(offset + 2)], next: null } : { items: [entry(offset + 1)], next: 'p2' })
}

beforeEach(() => {
  invalidateHistory()
  scoreHistoryPage.mockReset()
  scoreHistoryPage.mockImplementation(twoPages)
})

afterEach(() => vi.useRealTimers())

describe('historyCache', () => {
  it('lädt alle Seiten, meldet den Fortschritt und speichert das Ergebnis', async () => {
    const progress: number[] = []
    const data = await fetchHistory({}, (n) => progress.push(n)).promise

    expect(data.map((e) => e.gameId)).toEqual([1, 2])
    expect(progress).toEqual([1])
    expect(scoreHistoryPage).toHaveBeenCalledTimes(2)
    // Große Seiten: wenige Rundreisen auch über viele Jahre
    expect(scoreHistoryPage).toHaveBeenNthCalledWith(1, {}, null, HISTORY_PAGE_GAMES)
    expect(scoreHistoryPage).toHaveBeenNthCalledWith(2, {}, 'p2', HISTORY_PAGE_GAMES)
    expect(peekHistory({})?.data).toBe(data)
  })

  it('legt gleichzeitige Anfragen für denselben Zeitraum zusammen, getrennt je Zeitraum', async () => {
    const [a, b, c] = await Promise.all([
      fetchHistory({}).promise,
      fetchHistory({}).promise,
      fetchHistory({ from: '2026-01-01' }).promise,
    ])

    expect(a).toBe(b)
    expect(c.map((e) => e.gameId)).toEqual([101, 102])
    expect(scoreHistoryPage).toHaveBeenCalledTimes(4)
  })

  it('gilt nur für eine begrenzte Zeit als aktuell', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-14T18:00:00Z'))
    await fetchHistory({}).promise
    const cached = peekHistory({})!

    expect(isFresh(cached)).toBe(true)
    vi.setSystemTime(Date.now() + HISTORY_MAX_AGE_MS)
    expect(isFresh(cached)).toBe(false)
  })

  it('verwirft alles, wenn Daten geändert wurden – auch eine laufende Anfrage wird nicht mehr gespeichert', async () => {
    await fetchHistory({}).promise
    const running = fetchHistory({ from: '2026-01-01' }).promise

    for (const listener of changeListeners) listener()
    await running

    expect(peekHistory({})).toBeUndefined()
    expect(peekHistory({ from: '2026-01-01' })).toBeUndefined()
  })

  it('verwirft gezielt einen Zeitraum', async () => {
    await fetchHistory({}).promise
    await fetchHistory({ from: '2026-01-01' }).promise

    invalidateHistory({ from: '2026-01-01' })

    expect(peekHistory({})).toBeDefined()
    expect(peekHistory({ from: '2026-01-01' })).toBeUndefined()
  })

  it('behält höchstens eine begrenzte Zahl Zeiträume, der zuerst geladene fällt heraus', async () => {
    for (let i = 0; i <= HISTORY_MAX_ENTRIES; i++) await fetchHistory({ to: `2026-01-${String(i + 1).padStart(2, '0')}` }).promise

    expect(peekHistory({ to: '2026-01-01' })).toBeUndefined()
    expect(peekHistory({ to: `2026-01-${String(HISTORY_MAX_ENTRIES + 1).padStart(2, '0')}` })).toBeDefined()
  })

  it('speichert bei einem Fehler nichts und lässt einen neuen Versuch zu', async () => {
    scoreHistoryPage.mockRejectedValueOnce(new Error('offline'))
    await expect(fetchHistory({}).promise).rejects.toThrow('offline')
    expect(peekHistory({})).toBeUndefined()

    await expect(fetchHistory({}).promise).resolves.toHaveLength(2)
  })
})
