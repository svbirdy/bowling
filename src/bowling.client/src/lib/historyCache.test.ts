import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ScoreHistoryEntry, ScoreHistoryPage } from './types.ts'

// Der Server wird nachgebildet: zwei Seiten je Zeitraum, jede Anfrage wird mitgezählt.
const scoreHistoryPage = vi.fn<(range: { from?: string; to?: string }, after?: string | null, games?: number) => Promise<ScoreHistoryPage>>()
// Monate mit Spielen; ohne Angabe keine (dann wird der ganze Zeitraum am Stück geladen).
const months = vi.fn<() => Promise<{ month: string; days: number; games: number }[]>>()
const changeListeners: (() => void)[] = []
vi.mock('./api.ts', () => ({
  api: {
    scoreHistoryPage: (range: { from?: string; to?: string }, after?: string | null, games?: number) => scoreHistoryPage(range, after, games),
    games: { months: () => months() },
  },
  onDataChanged: (listener: () => void) => changeListeners.push(listener),
}))

const { fetchHistory, HISTORY_MAX_AGE_MS, HISTORY_MAX_ENTRIES, HISTORY_PAGE_GAMES, HISTORY_PARALLEL, historyChunks, invalidateHistory, isFresh, peekHistory } = await import(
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
  months.mockReset()
  months.mockResolvedValue([])
})

afterEach(() => vi.useRealTimers())

describe('historyCache', () => {
  it('lädt alle Seiten, meldet den Fortschritt und speichert das Ergebnis', async () => {
    const progress: number[] = []
    const data = await fetchHistory({}, (n) => progress.push(n)).promise

    expect(data.map((e) => e.gameId)).toEqual([1, 2])
    expect(progress).toEqual([1, 2])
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

  it('lädt in Teilen zu einer Seite, höchstens HISTORY_PARALLEL gleichzeitig, und setzt chronologisch zusammen', async () => {
    const years = [2019, 2020, 2021, 2022, 2023, 2024]
    // Je Jahr eine volle Seite Spiele im November: ein Teil je Jahr.
    months.mockResolvedValue(years.map((y) => ({ month: `${y}-11`, days: 4, games: HISTORY_PAGE_GAMES })))
    // Je Teil eine Seite; frühere Jahre antworten später, damit die Reihenfolge nicht vom Eintreffen abhängt.
    let running = 0
    let most = 0
    scoreHistoryPage.mockImplementation(async (range) => {
      running++
      most = Math.max(most, running)
      const year = Number((range.from ?? range.to)!.slice(0, 4))
      await new Promise((resolve) => setTimeout(resolve, (2030 - year) * 2))
      running--
      return { items: [{ ...entry(year), playedOn: range.from! }], next: null }
    })
    const progress: number[] = []

    const data = await fetchHistory({ from: '2019-06-01' }, (n) => progress.push(n)).promise

    expect(data.map((e) => e.gameId)).toEqual(years)
    expect(scoreHistoryPage.mock.calls.map(([range]) => range)).toEqual(
      expect.arrayContaining([
        { from: '2019-06-01', to: '2020-10-31' },
        { from: '2020-11-01', to: '2021-10-31' },
        { from: '2024-11-01' },
      ]),
    )
    expect(scoreHistoryPage).toHaveBeenCalledTimes(years.length)
    expect(most).toBe(HISTORY_PARALLEL)
    expect(progress.at(-1)).toBe(years.length)
  })

  it('lädt den ganzen Zeitraum am Stück, wenn die Jahre nicht abrufbar sind', async () => {
    months.mockRejectedValue(new Error('offline'))
    await expect(fetchHistory({}).promise).resolves.toHaveLength(2)
    expect(scoreHistoryPage).toHaveBeenNthCalledWith(1, {}, null, HISTORY_PAGE_GAMES)
  })

  it('speichert bei einem Fehler nichts und lässt einen neuen Versuch zu', async () => {
    scoreHistoryPage.mockRejectedValueOnce(new Error('offline'))
    await expect(fetchHistory({}).promise).rejects.toThrow('offline')
    expect(peekHistory({})).toBeUndefined()

    await expect(fetchHistory({}).promise).resolves.toHaveLength(2)
  })
})

describe('historyChunks', () => {
  const m = (...list: [string, number][]) => list.map(([month, games]) => ({ month, games }))

  it('fasst Monate zu Teilen mit höchstens einer Seite Spielen zusammen, lückenlos über den Zeitraum', () => {
    expect(
      historyChunks({ from: '2021-05-10', to: '2023-02-01' }, m(['2020-12', 9], ['2021-06', 6], ['2022-01', 5], ['2022-03', 7], ['2023-01', 3], ['2024-03', 9]), 10),
    ).toEqual([
      { from: '2021-05-10', to: '2021-12-31' },
      { from: '2022-01-01', to: '2022-02-28' },
      { from: '2022-03-01', to: '2023-02-01' },
    ])
  })

  it('lässt die Ränder offen und gibt einem zu großen Monat einen eigenen Teil', () => {
    // Monate kommen vom Server neueste zuerst
    expect(historyChunks({}, m(['2024-02', 3], ['2023-12', 25], ['2023-11', 2]), 10)).toEqual([
      { to: '2023-11-30' },
      { from: '2023-12-01', to: '2024-01-31' },
      { from: '2024-02-01' },
    ])
  })

  it('bleibt beim ganzen Zeitraum, wenn alles in einen Teil passt', () => {
    expect(historyChunks({ from: '2025-01-01' }, m(['2025-03', 4], ['2025-04', 6]), 10)).toEqual([{ from: '2025-01-01' }])
    expect(historyChunks({}, m(['2019-01', 1], ['2021-04', 1]))).toEqual([{}])
    expect(historyChunks({}, [])).toEqual([{}])
  })
})
