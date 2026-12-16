import { describe, expect, it } from 'vitest'
import { buildHeadToHead, colorShare, duelShare } from './headToHead.ts'
import { opponentRecords, playerGames } from './playerDetail.ts'
import type { ScoreHistoryEntry } from './types.ts'

/** Zufällige, aber feste Historie: 60 Spiele mit je 2–5 von 8 Spielern, chronologisch. */
function sampleHistory(): ScoreHistoryEntry[] {
  let seed = 42
  const next = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31
  const history: ScoreHistoryEntry[] = []
  for (let game = 1; game <= 60; game++) {
    const playedOn = `2025-${String(1 + Math.floor(game / 6)).padStart(2, '0')}-${String(1 + (game % 6) * 4).padStart(2, '0')}`
    const players = [1, 2, 3, 4, 5, 6, 7, 8].filter(() => next() < 0.5).slice(0, 5)
    if (players.length < 2) players.push(players[0] === 1 ? 2 : 1)
    for (const playerId of players) {
      history.push({ gameId: game, playedOn, playerId, playerName: `Spieler ${playerId}`, score: 80 + Math.floor(next() * 12) * 10 })
    }
  }
  return history
}

describe('opponentRecords', () => {
  it('stimmt mit der Duell-Matrix (buildHeadToHead) überein', () => {
    const history = sampleHistory()
    const h2h = buildHeadToHead(history)
    for (const playerId of [1, 4, 8]) {
      const expected = h2h.players
        .filter((p) => p.id !== playerId)
        .flatMap((p) => {
          const r = h2h.pair(playerId, p.id)
          const meetings = h2h.meetings(playerId, p.id)
          if (!r || meetings.length === 0) return []
          const mean = (v: number[]) => Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10
          return [
            {
              id: p.id,
              name: p.name,
              games: meetings.length,
              wins: r.wins,
              losses: r.losses,
              ties: r.ties,
              share: duelShare(r),
              colorShare: colorShare(r),
              averageOwn: mean(meetings.map((m) => m.scoreA)),
              averageOpponent: mean(meetings.map((m) => m.scoreB)),
              lastPlayedOn: meetings[meetings.length - 1].playedOn,
            },
          ]
        })
        .sort((a, b) => b.games - a.games || a.name.localeCompare(b.name, 'de'))
      expect(expected.length).toBeGreaterThan(3)
      expect(opponentRecords(history, playerId)).toEqual(expected)
    }
  })
})

describe('playerGames', () => {
  it('liefert die Spiele des Spielers mit Platz und Teilnehmerzahl, chronologisch', () => {
    const history = sampleHistory()
    for (const playerId of [1, 4, 8]) {
      const expected = history
        .filter((e) => e.playerId === playerId)
        .map((e) => {
          const game = history.filter((o) => o.gameId === e.gameId)
          return { gameId: e.gameId, playedOn: e.playedOn, score: e.score, rank: 1 + game.filter((o) => o.score > e.score).length, participants: game.length }
        })
      expect(expected.length).toBeGreaterThan(10)
      expect(playerGames(history, playerId)).toEqual(expected)
    }
    expect(playerGames(history, 999)).toEqual([])
  })
})
