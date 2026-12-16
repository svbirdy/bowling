import { describe, expect, it } from 'vitest'
import { buildEvenings, gameNumberEffect, groupEvenings, multiGameEvenings } from './evenings.ts'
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

describe('groupEvenings', () => {
  const on = (playedOn: string, gameId: number, playerId: number, score: number) => ({ ...entry(gameId, playerId, score), playedOn })

  it('gruppiert nach Datum, neuester Abend zuerst, und zählt die Spiele', () => {
    const groups = groupEvenings([on('2025-01-08', 1, 1, 100), on('2025-01-08', 1, 2, 110), on('2025-01-08', 2, 1, 120), on('2026-03-04', 3, 1, 90)])
    expect(groups.map((g) => [g.date, g.games, g.entries.length])).toEqual([
      ['2026-03-04', 1, 1],
      ['2025-01-08', 2, 3],
    ])
  })

  it('ordnet unsortierte Ergebnisse eines Abends nach Spiel', () => {
    const [group] = groupEvenings([entry(2, 1, 120), entry(1, 1, 100), entry(1, 2, 110)])
    expect(group.entries.map((e) => e.gameId)).toEqual([1, 1, 2])
    expect(group.games).toBe(2)
  })
})

describe('gameNumberEffect', () => {
  // Zwei Bahnen parallel, Spieler setzen aus und wechseln die Bahn: Die Reihenfolge je Spieler muss der seiner Runden folgen.
  const history: ScoreHistoryEntry[] = []
  let game = 1
  for (let d = 1; d <= 30; d++) {
    const playedOn = `2026-01-${String(d).padStart(2, '0')}`
    for (let r = 0; r < 1 + (d % 5); r++) {
      for (let lane = 0; lane < 2; lane++, game++) {
        for (let p = 1; p <= 8; p++) {
          if ((p + lane + r + d) % 3 === 0) continue
          history.push({ gameId: game, playedOn, playerId: p, playerName: `Spieler ${p}`, score: 80 + ((p * 37 + game * 11) % 140) })
        }
      }
    }
  }

  /** Bisherige Rechnung über die vollständig ausgewerteten Abende (Ergebnisse je Runde) */
  function expected(playerId: number | null) {
    const evenings = buildEvenings(history)
    const fromRounds = evenings.flatMap((ev) =>
      ev.players.filter((p) => p.games > 1).map((p) => ({ id: p.id, name: p.name, scores: p.scores.filter((s): s is number => s !== null) })),
    )
    return gameNumberEffect(fromRounds, playerId)
  }

  it('rechnet aus den gruppierten Ergebnissen wie aus den ausgewerteten Abenden', () => {
    const playerEvenings = multiGameEvenings(groupEvenings(history))
    expect(gameNumberEffect(playerEvenings, null)).toEqual(expected(null))
    expect(gameNumberEffect(playerEvenings, 3)).toEqual(expected(3))
    expect(gameNumberEffect(playerEvenings, null).length).toBeGreaterThan(2)
  })

  it('lässt Spieler mit nur einem Spiel am Abend weg', () => {
    const playerEvenings = multiGameEvenings(groupEvenings([entry(1, 1, 100), entry(1, 2, 110), entry(2, 1, 120)]))
    expect(playerEvenings).toEqual([{ id: 1, name: 'Spieler 1', scores: [100, 120] }])
  })
})
