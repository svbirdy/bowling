import { describe, expect, it } from 'vitest'
import { applyHandicap, DEFAULT_HANDICAP, handicapAverage, handicapFor, handicapStandings, type HandicapGame, type HandicapRow, type HandicapSettings } from './handicap.ts'
import type { DateRange } from './dateRange.ts'
import type { ScoreHistoryEntry } from './types.ts'

const entry = (gameId: number, playedOn: string, playerId: number, score: number): ScoreHistoryEntry => ({
  gameId,
  playedOn,
  playerId,
  playerName: `Spieler ${playerId}`,
  score,
})

describe('handicapAverage', () => {
  it('schneidet Nachkommastellen ab statt zu runden (USBC)', () => {
    expect(handicapAverage(143.8)).toBe(143)
    expect(handicapAverage(143.2)).toBe(143)
    expect(handicapAverage(150)).toBe(150)
  })
})

describe('handicapFor', () => {
  const s = { base: 200, percent: 80, minGames: 3 }

  it('rechnet mit dem abgeschnittenen Schnitt und schneidet das Ergebnis ab', () => {
    // 143,8 → 143; (200 − 143) × 80 % = 45,6 → 45. Mit gerundetem Schnitt (144) wären es 44.
    expect(handicapFor(143.8, s)).toBe(45)
  })

  it('ist ganzzahlig exakt (keine Gleitkomma-Fehler)', () => {
    // (200 − 145) × 80 % = 44 genau
    expect(handicapFor(145, s)).toBe(44)
    // (220 − 155) × 90 % = 58,5 → 58
    expect(handicapFor(155.9, { base: 220, percent: 90, minGames: 3 })).toBe(58)
  })

  it('wird nie negativ', () => {
    expect(handicapFor(210, s)).toBe(0)
    expect(handicapFor(200.9, s)).toBe(0)
  })
})

describe('applyHandicap', () => {
  it('nutzt den abgeschnittenen Schnitt aller Spiele vor dem Abend', () => {
    const history = [
      entry(1, '2026-01-01', 1, 140),
      entry(2, '2026-01-01', 1, 141),
      entry(3, '2026-01-01', 1, 141), // Schnitt 140,67 → 140
      entry(4, '2026-01-08', 1, 150),
      entry(5, '2026-01-08', 1, 180), // gleicher Abend: zählt noch nicht für das Handicap
    ]
    const games = applyHandicap(history, DEFAULT_HANDICAP)

    expect(games.slice(0, 3).map((g) => g.handicap)).toEqual([null, null, null])
    expect(games[3]).toMatchObject({ baseAverage: 140, handicap: 48 }) // (200 − 140) × 80 % = 48
    expect(games[4]).toMatchObject({ baseAverage: 140, handicap: 48 })
  })

  it('handicapStandings: Handicap für den nächsten Abend aus allen Spielen', () => {
    const history = [entry(1, '2026-01-01', 1, 150), entry(2, '2026-01-01', 1, 151), entry(3, '2026-01-01', 1, 151)]
    const [row] = handicapStandings(history, {}, DEFAULT_HANDICAP)
    // Schnitt 150,67 → 150; (200 − 150) × 80 % = 40
    expect(row.nextHandicap).toBe(40)
  })
})

/** Bisherige Wertung als Referenz: über applyHandicap (ein Objekt je Ergebnis), dann gruppiert */
function referenceStandings(history: ScoreHistoryEntry[], range: DateRange, s: HandicapSettings): HandicapRow[] {
  const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length
  const round1 = (v: number) => Math.round(v * 10) / 10
  const inPeriod = applyHandicap(history, s).filter((g) => (!range.from || g.playedOn >= range.from) && (!range.to || g.playedOn <= range.to))
  const wins = new Map<number, number>()
  const byGame = new Map<number, HandicapGame[]>()
  for (const g of inPeriod) if (g.handicap !== null) byGame.set(g.gameId, [...(byGame.get(g.gameId) ?? []), g])
  for (const entries of byGame.values()) {
    if (entries.length < 2) continue
    const best = Math.max(...entries.map((g) => g.score + g.handicap!))
    for (const g of entries) if (g.score + g.handicap! === best) wins.set(g.playerId, (wins.get(g.playerId) ?? 0) + 1)
  }
  const players = [...new Set(inPeriod.map((g) => g.playerId))]
  return players
    .map((playerId): HandicapRow => {
      const own = inPeriod.filter((g) => g.playerId === playerId)
      const rated = own.filter((g) => g.handicap !== null)
      const all = history.filter((e) => e.playerId === playerId)
      const overall = mean(all.map((e) => e.score))
      return {
        playerId,
        playerName: own[own.length - 1].playerName,
        games: own.length,
        rated: rated.length,
        scratchAverage: round1(mean(own.map((g) => g.score))),
        ratedScratchAverage: rated.length ? round1(mean(rated.map((g) => g.score))) : null,
        averageHandicap: rated.length ? round1(mean(rated.map((g) => g.handicap!))) : null,
        handicapAverage: rated.length ? round1(mean(rated.map((g) => g.score + g.handicap!))) : null,
        wins: wins.get(playerId) ?? 0,
        nextHandicap: all.length >= s.minGames ? handicapFor(overall, s) : null,
        overallAverage: round1(overall),
        overallGames: all.length,
      }
    })
    .sort(
      (a, b) =>
        (b.handicapAverage ?? -Infinity) - (a.handicapAverage ?? -Infinity) ||
        b.scratchAverage - a.scratchAverage ||
        a.playerName.localeCompare(b.playerName, 'de'),
    )
}

describe('handicapStandings', () => {
  // 30 Abende mit zwei parallelen Spielen, wechselnde Besetzung, grobe Punkte (Gleichstände nach Handicap kommen vor).
  let seed = 5
  const next = () => (seed = (seed * 48271) % 2147483647) / 2147483647
  const history: ScoreHistoryEntry[] = []
  let gameId = 1
  for (let day = 0; day < 30; day++) {
    const playedOn = new Date(Date.UTC(2025, 0, 1 + day * 7)).toISOString().slice(0, 10)
    for (let g = 0; g < 2; g++, gameId++) {
      for (let playerId = 1; playerId <= 9; playerId++) {
        if (playerId === 9 && day < 20) continue
        if (next() < 0.35) continue
        history.push(entry(gameId, playedOn, playerId, 80 + Math.floor(next() * 14) * 10))
      }
    }
  }

  it('stimmt mit der Wertung über applyHandicap überein, für Zeiträume und Einstellungen', () => {
    const ranges: DateRange[] = [{}, { from: '2025-03-01' }, { to: '2025-04-15' }, { from: '2025-02-01', to: '2025-05-31' }]
    const settings: HandicapSettings[] = [DEFAULT_HANDICAP, { base: 220, percent: 90, minGames: 5 }, { base: 150, percent: 100, minGames: 1 }]
    for (const range of ranges) {
      for (const s of settings) expect(handicapStandings(history, range, s)).toEqual(referenceStandings(history, range, s))
    }
    const standings = handicapStandings(history, {}, DEFAULT_HANDICAP)
    expect(standings.some((r) => r.wins > 0)).toBe(true)
    expect(standings.reduce((sum, r) => sum + r.wins, 0)).toBeGreaterThan(30)
  })
})
