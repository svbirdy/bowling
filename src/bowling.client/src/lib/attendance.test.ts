import { describe, expect, it } from 'vitest'
import { attendanceCell, buildAttendance, type AttendanceCell } from './attendance.ts'
import type { ScoreHistoryEntry } from './types.ts'

/**
 * 40 Abende, 7 Spieler mit Lücken; Spieler 6 kommt erst später dazu, Spieler 7 hört früh auf. An manchen Abenden
 * mehrere Spiele.
 */
function sampleHistory(): ScoreHistoryEntry[] {
  let seed = 11
  const next = () => (seed = (seed * 48271) % 2147483647) / 2147483647
  const history: ScoreHistoryEntry[] = []
  let gameId = 1
  for (let day = 0; day < 40; day++) {
    const playedOn = new Date(Date.UTC(2025, 0, 1 + day * 7)).toISOString().slice(0, 10)
    const games = 1 + Math.floor(next() * 3)
    for (let g = 0; g < games; g++, gameId++) {
      for (let playerId = 1; playerId <= 7; playerId++) {
        if (playerId === 6 && day < 15) continue
        if (playerId === 7 && day > 10) continue
        if (next() < 0.3) continue
        history.push({ gameId, playedOn, playerId, playerName: `Spieler ${playerId}`, score: 60 + Math.floor(next() * 200) })
      }
    }
  }
  return history
}

/** Referenz: jede Zelle einzeln aus der Historie, Serien durch Abzählen */
function reference(history: ScoreHistoryEntry[], playerId: number, dates: string[]) {
  const cells: AttendanceCell[] = dates.map((date) => {
    const own = history.filter((e) => e.playerId === playerId && e.playedOn === date)
    return {
      games: own.length,
      average: own.length ? Math.round((own.reduce((s, e) => s + e.score, 0) / own.length) * 10) / 10 : null,
      firstGameId: own.length ? Math.min(...own.map((e) => e.gameId)) : null,
      beforeFirst: false,
    }
  })
  const first = cells.findIndex((c) => c.games > 0)
  cells.forEach((c, i) => (c.beforeFirst = i < first))
  let longest = 0
  let run = 0
  for (const c of cells) {
    run = c.games > 0 ? run + 1 : 0
    longest = Math.max(longest, run)
  }
  const present = cells.filter((c) => c.games > 0).length
  return { cells, present, possible: dates.length - first, currentStreak: run, longestStreak: longest }
}

describe('buildAttendance', () => {
  const history = sampleHistory()
  const calendar = buildAttendance(history)
  const dates = calendar.evenings.map((e) => e.date)

  it('ergibt je Spieler Zellen, Quote und Serien wie die Referenz', () => {
    expect(calendar.rows).toHaveLength(7)
    for (const row of calendar.rows) {
      const expected = reference(history, row.id, dates)
      expect(dates.map((_, i) => attendanceCell(row, i))).toEqual(expected.cells)
      expect([row.present, row.possible, row.currentStreak, row.longestStreak]).toEqual([
        expected.present,
        expected.possible,
        expected.currentStreak,
        expected.longestStreak,
      ])
      expect(row.rate).toBe(expected.present / expected.possible)
    }
  })

  it('zählt Neue erst ab dem ersten Auftritt; wer aufgehört hat, hat keine aktuelle Serie', () => {
    const late = calendar.rows.find((r) => r.id === 6)!
    expect(late.possible).toBe(dates.length - late.first)
    expect(late.first).toBeGreaterThanOrEqual(15)
    expect(attendanceCell(late, 0).beforeFirst).toBe(true)

    const gone = calendar.rows.find((r) => r.id === 7)!
    expect(gone.currentStreak).toBe(0)
    expect(gone.longestStreak).toBeGreaterThan(0)
  })

  it('sortiert nach Quote, die treuesten zuerst', () => {
    const rates = calendar.rows.map((r) => r.rate)
    expect(rates).toEqual([...rates].sort((a, b) => b - a))
  })
})
