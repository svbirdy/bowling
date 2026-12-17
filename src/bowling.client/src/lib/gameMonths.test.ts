import { describe, expect, it } from 'vitest'
import { changesMonths, formatPeriod, groupByYear, isPeriod, periodEnd } from './gameMonths.ts'
import { gamesHref, parseRoute } from './router.ts'
import type { Game } from './types.ts'

describe('gameMonths', () => {
  it('erkennt gültige Jahre und Monate', () => {
    expect(isPeriod('2025')).toBe(true)
    expect(isPeriod('2025-03')).toBe(true)
    expect(isPeriod('2025-13')).toBe(false)
    expect(isPeriod('2025-3')).toBe(false)
    expect(isPeriod('25')).toBe(false)
    expect(isPeriod(null)).toBe(false)
  })

  it('liefert den ersten Tag nach dem Zeitraum, auch über den Jahreswechsel', () => {
    expect(periodEnd('2025-03')).toBe('2025-04-01')
    expect(periodEnd('2025-09')).toBe('2025-10-01')
    expect(periodEnd('2025-12')).toBe('2026-01-01')
    expect(periodEnd('2025')).toBe('2026-01-01')
  })

  it('formatiert Zeiträume deutsch', () => {
    expect(formatPeriod('2025-03')).toBe('März 2025')
    expect(formatPeriod('2025')).toBe('2025')
  })

  it('gruppiert nach Jahr in der gelieferten Reihenfolge und zählt die Spieltage', () => {
    const m = (month: string, days: number) => ({ month, days, games: days * 3 })
    const years = groupByYear([m('2026-02', 4), m('2026-01', 3), m('2025-12', 2)])
    expect(years.map((y) => [y.year, y.days, y.months.length])).toEqual([
      ['2026', 7, 2],
      ['2025', 2, 1],
    ])
  })

  it('erkennt, ob eine Änderung die Monatsübersicht betrifft', () => {
    const game = (playedOn: string, playerIds: number[], score = 0): Game => ({
      id: 1,
      playedOn,
      location: null,
      notes: null,
      createdAtUtc: '',
      updatedAtUtc: '',
      entries: playerIds.map((playerId, position) => ({
        playerId,
        playerName: '',
        position,
        rolls: [],
        score,
        isComplete: false,
        strikes: 0,
        spares: 0,
        framesBehind: 0,
      })),
    })
    const before = game('2026-03-02', [1, 2])
    expect(changesMonths(before, game('2026-03-02', [2, 1], 9))).toBe(false) // nur ein Wurf
    expect(changesMonths(before, game('2026-04-02', [1, 2]))).toBe(true)
    expect(changesMonths(before, game('2026-03-02', [1, 3]))).toBe(true)
    expect(changesMonths(undefined, before)).toBe(true)
  })
})

describe('Spieleliste in der URL', () => {
  it('liest Spieler und Zeitraum und lässt ungültige Werte weg', () => {
    expect(parseRoute('/games?spieler=3&ab=2025-03')).toEqual({ name: 'games', playerId: 3, period: '2025-03' })
    expect(parseRoute('/games?ab=2025')).toEqual({ name: 'games', period: '2025' })
    expect(parseRoute('/games?ab=2025-3')).toEqual({ name: 'games' })
    expect(parseRoute('/games')).toEqual({ name: 'games' })
  })

  it('baut Links mit Spieler und Zeitraum', () => {
    expect(gamesHref()).toBe('/games')
    expect(gamesHref(3)).toBe('/games?spieler=3')
    expect(gamesHref(undefined, '2025')).toBe('/games?ab=2025')
    expect(gamesHref(3, '2025-03')).toBe('/games?spieler=3&ab=2025-03')
  })
})
