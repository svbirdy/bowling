import { describe, expect, it } from 'vitest'
import { buildEvenings } from './evenings.ts'
import type { ScoreHistoryEntry } from './types.ts'

const entry = (gameId: number, playerId: number, score: number): ScoreHistoryEntry => ({
  gameId,
  playedOn: '2026-12-10',
  playerId,
  playerName: `Spieler ${playerId}`,
  score,
})

describe('buildEvenings', () => {
  it('zählt auf einer Bahn jedes Spiel als eigene Runde, auch wenn jemand aussetzt', () => {
    const [evening] = buildEvenings([entry(1, 1, 100), entry(1, 2, 120), entry(2, 1, 110), entry(3, 1, 130), entry(3, 2, 90)])
    expect(evening.rounds).toEqual([[1], [2], [3]])
    const two = evening.players.find((p) => p.id === 2)!
    expect(two.scores).toEqual([120, null, 90])
    expect(evening.bestPerRound).toEqual([120, 110, 130])
  })

  it('fasst Spiele paralleler Bahnen zu Runden zusammen', () => {
    // Runde 1: Bahn A (Spiel 1: Spieler 1, 2) und Bahn B (Spiel 2: Spieler 3, 4); Runde 2: Spiel 3 und 4 in neuer Besetzung.
    const [evening] = buildEvenings([
      entry(1, 1, 100),
      entry(1, 2, 150),
      entry(2, 3, 140),
      entry(2, 4, 90),
      entry(3, 1, 120),
      entry(3, 3, 110),
      entry(4, 2, 130),
      entry(4, 4, 160),
    ])
    expect(evening.gameIds).toEqual([1, 2, 3, 4])
    expect(evening.rounds).toEqual([
      [1, 2],
      [3, 4],
    ])
    const one = evening.players.find((p) => p.id === 1)!
    expect(one.scores).toEqual([100, 120])
    expect(one.gameIds).toEqual([1, 3])
    expect(evening.bestPerRound).toEqual([150, 160])
  })

  it('vergibt bei gleichem Schnitt denselben Platz', () => {
    const [evening] = buildEvenings([entry(1, 1, 100), entry(1, 2, 100), entry(1, 3, 90)])
    expect(evening.players.map((p) => p.rank)).toEqual([1, 1, 3])
  })
})
