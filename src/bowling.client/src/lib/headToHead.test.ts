import { describe, expect, it } from 'vitest'
import { buildHeadToHead, meetingGranularity, meetingsByPeriod, type Meeting } from './headToHead.ts'
import type { ScoreHistoryEntry } from './types.ts'

/** Spiele mit wechselnder Besetzung, auch gleichen Ergebnissen (Unentschieden), chronologisch nach Spiel */
function sampleHistory(): ScoreHistoryEntry[] {
  let seed = 7
  const next = () => (seed = (seed * 48271) % 2147483647) / 2147483647
  const history: ScoreHistoryEntry[] = []
  for (let game = 1; game <= 120; game++) {
    const playedOn = `2026-${String(1 + Math.floor(game / 12)).padStart(2, '0')}-${String(1 + (game % 12)).padStart(2, '0')}`
    for (let playerId = 1; playerId <= 9; playerId++) {
      if (next() < 0.45) continue
      history.push({ gameId: game, playedOn, playerId, playerName: `Spieler ${playerId}`, score: 80 + Math.floor(next() * 8) * 10 })
    }
  }
  return history
}

/** Referenz: jedes Paar in jedem Spiel aus Sicht von a, ohne Abkürzungen */
function reference(history: ScoreHistoryEntry[], a: number, b: number) {
  const meetings = []
  for (const gameId of new Set(history.map((e) => e.gameId))) {
    const own = history.find((e) => e.gameId === gameId && e.playerId === a)
    const other = history.find((e) => e.gameId === gameId && e.playerId === b)
    if (own && other) meetings.push({ gameId, playedOn: own.playedOn, scoreA: own.score, scoreB: other.score })
  }
  return {
    wins: meetings.filter((m) => m.scoreA > m.scoreB).length,
    losses: meetings.filter((m) => m.scoreA < m.scoreB).length,
    ties: meetings.filter((m) => m.scoreA === m.scoreB).length,
    meetings,
  }
}

describe('buildHeadToHead', () => {
  const history = sampleHistory()
  const h2h = buildHeadToHead(history)

  it('ergibt je Paar in beiden Richtungen Bilanz und Begegnungen wie die Referenz', () => {
    let pairs = 0
    for (let a = 1; a <= 9; a++) {
      for (let b = 1; b <= 9; b++) {
        if (a === b) continue
        const { meetings, ...expected } = reference(history, a, b)
        expect(h2h.meetings(a, b)).toEqual(meetings)
        if (meetings.length === 0) {
          expect(h2h.pair(a, b)).toBeUndefined()
        } else {
          expect(h2h.pair(a, b)).toEqual({ ...expected, games: meetings.length })
          pairs++
        }
      }
    }
    expect(pairs).toBeGreaterThan(40)
  })

  it('summiert die Bilanz je Spieler über alle Gegner', () => {
    for (const p of h2h.players) {
      const others = h2h.players.filter((o) => o.id !== p.id).map((o) => reference(history, p.id, o.id))
      expect([p.wins, p.losses, p.ties]).toEqual([
        others.reduce((s, r) => s + r.wins, 0),
        others.reduce((s, r) => s + r.losses, 0),
        others.reduce((s, r) => s + r.ties, 0),
      ])
      expect(p.duels).toBe(p.wins + p.losses + p.ties)
    }
    expect(h2h.players.some((p) => p.ties > 0)).toBe(true)
  })

  it('kennt kein Duell eines Spielers mit sich selbst', () => {
    expect(h2h.pair(1, 1)).toBeUndefined()
    expect(h2h.meetings(1, 1)).toEqual([])
  })
})

describe('meetingsByPeriod', () => {
  const m = (playedOn: string, scoreA: number, scoreB: number, gameId = 1): Meeting => ({ gameId, playedOn, scoreA, scoreB })

  it('mittelt den Abstand je Monat, zählt Siege und lässt keine Lücke', () => {
    const periods = meetingsByPeriod([m('2026-01-07', 150, 120), m('2026-01-21', 100, 110), m('2026-01-28', 130, 130), m('2026-03-04', 90, 100)], 'month')
    expect(periods).toEqual([
      { period: '2026-01', games: 3, wins: 1, losses: 1, ties: 1, difference: 6.7 },
      { period: '2026-02', games: 0, wins: 0, losses: 0, ties: 0, difference: null },
      { period: '2026-03', games: 1, wins: 0, losses: 1, ties: 0, difference: -10 },
    ])
  })

  it('fasst Quartale zusammen', () => {
    const periods = meetingsByPeriod([m('2025-02-05', 150, 140), m('2025-03-26', 130, 140), m('2025-07-02', 160, 100)], 'quarter')
    expect(periods.map((p) => [p.period, p.games, p.difference])).toEqual([
      ['2025-Q1', 2, 0],
      ['2025-Q2', 0, null],
      ['2025-Q3', 1, 60],
    ])
  })

  it('nimmt Quartale erst bei mehr als drei Jahren Spanne', () => {
    expect(meetingGranularity([m('2023-01-04', 1, 0), m('2025-12-31', 1, 0)])).toBe('month')
    expect(meetingGranularity([m('2023-01-04', 1, 0), m('2026-01-07', 1, 0)])).toBe('quarter')
    expect(meetingsByPeriod([], 'month')).toEqual([])
  })
})
