import { describe, expect, it } from 'vitest'
import { applyHandicap, DEFAULT_HANDICAP, handicapAverage, handicapFor, handicapStandings } from './handicap.ts'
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
