import { describe, expect, it } from 'vitest'
import { buildProfiles, MIN_GAMES } from './playerProfile.ts'
import type { PlayerFrameStatsWithScores } from './types.ts'
import { pushTo } from './group.ts'

function groupBy<K>(entries: Entry[], key: (e: Entry) => K): Map<K, Entry[]> {
  const map = new Map<K, Entry[]>()
  for (const e of entries) pushTo(map, key(e), e)
  return map
}

interface Entry {
  gameId: number
  playerId: number
  score: number
}

/** Pseudozufällige Spiele: 1–4 Spieler je Spiel aus 6 Spielern, Gleichstände eingeschlossen. */
function sampleEntries(): Entry[] {
  let seed = 7
  const next = (n: number) => {
    seed = (seed * 1103515245 + 12345) % 2 ** 31
    return Math.floor(seed / 2 ** 16) % n
  }
  const entries: Entry[] = []
  for (let gameId = 1; gameId <= 300; gameId++) {
    const players = new Set(Array.from({ length: 1 + next(4) }, () => 1 + next(6)))
    for (const playerId of players) entries.push({ gameId, playerId, score: 60 + 10 * next(20) })
  }
  return entries
}

/** Wie der Server: Frame-Statistik (hier leer) mit Ergebnissummen und Siegen je Spieler. */
function serverStats(entries: Entry[]): PlayerFrameStatsWithScores[] {
  const byGame = groupBy(entries, (e) => e.gameId)
  return [...groupBy(entries, (e) => e.playerId)].map(([playerId, own]) => {
    let gamesWithOpponents = 0
    let wins = 0
    for (const e of own) {
      const game = byGame.get(e.gameId)!
      if (game.length < 2) continue
      gamesWithOpponents++
      if (e.score === Math.max(...game.map((g) => g.score))) wins++
    }
    return {
      playerId,
      playerName: `Spieler ${playerId}`,
      games: own.length,
      frames: Array.from({ length: 10 }, (_, i) => ({ number: i + 1, scoreSum: 0, strikes: 0, spares: 0, open: 0 })),
      firstBallCounts: Array.from({ length: 11 }, () => 0),
      strikes: 0,
      strikeChances: 0,
      spares: 0,
      spareChances: 0,
      scores: {
        sum: own.reduce((a, e) => a + e.score, 0),
        sumOfSquares: own.reduce((a, e) => a + e.score * e.score, 0),
        gamesWithOpponents,
        wins,
      },
    }
  })
}

/** Bisherige Rechnung aus der Historie: Mittelwert, Standardabweichung in zwei Durchgängen und Siegquote. */
function reference(entries: Entry[], playerId: number) {
  const scores = entries.filter((e) => e.playerId === playerId).map((e) => e.score)
  const mean = scores.reduce((a, b) => a + b, 0) / scores.length
  const spread = scores.length < 2 ? 0 : Math.sqrt(scores.reduce((sum, v) => sum + (v - mean) ** 2, 0) / (scores.length - 1))
  const byGame = groupBy(entries, (e) => e.gameId)
  let played = 0
  let won = 0
  for (const game of byGame.values()) {
    if (game.length < 2) continue
    const own = game.find((e) => e.playerId === playerId)
    if (!own) continue
    played++
    if (own.score === Math.max(...game.map((e) => e.score))) won++
  }
  return { average: mean, spread, winRate: played > 0 ? won / played : 0 }
}

describe('buildProfiles', () => {
  it('rechnet aus den Summen des Servers dasselbe wie aus der Historie', () => {
    const entries = sampleEntries()
    const { players, group } = buildProfiles(serverStats(entries))

    expect(players.length).toBeGreaterThan(3)
    for (const p of players) {
      const expected = reference(entries, p.playerId)
      expect(p.values.average).toBeCloseTo(expected.average, 9)
      expect(p.values.spread).toBeCloseTo(expected.spread, 9)
      expect(p.values.winRate).toBeCloseTo(expected.winRate, 9)
    }
    expect(players.map((p) => p.values.average)).toEqual([...players.map((p) => p.values.average)].sort((a, b) => b - a))
    expect(group?.average).toBeCloseTo(players.reduce((a, p) => a + p.values.average, 0) / players.length, 9)
  })

  it(`lässt Spieler mit weniger als ${MIN_GAMES} Spielen weg`, () => {
    const entries: Entry[] = [
      { gameId: 1, playerId: 1, score: 120 },
      { gameId: 1, playerId: 2, score: 130 },
      { gameId: 2, playerId: 1, score: 140 },
      { gameId: 3, playerId: 1, score: 160 },
    ]
    const { players, group } = buildProfiles(serverStats(entries))
    expect(players.map((p) => p.playerId)).toEqual([1])
    expect(players[0].values).toMatchObject({ average: 140, spread: 20, winRate: 0 })
    expect(group?.average).toBe(140)
    expect(buildProfiles(serverStats(entries.slice(0, 2))).group).toBeNull()
  })
})
