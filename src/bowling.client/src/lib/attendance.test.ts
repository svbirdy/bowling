import { describe, expect, it } from 'vitest'
import { attendanceCell, attendanceWindow, attendanceYears, attendanceTableRows, buildAttendance, presentPerEvening, teamMembers, teamOptions, type AttendanceCell } from './attendance.ts'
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

describe('Ausschnitt nach Jahr', () => {
  const evenings = ['2023-11-02', '2023-12-07', '2024-01-04', '2024-06-06', '2024-12-05', '2025-01-02'].map((date, i) => ({
    date,
    players: 1,
    games: 1,
    firstGameId: i + 1,
  }))

  it('listet die Jahre mit Abenden, das älteste zuerst', () => {
    expect(attendanceYears(evenings)).toEqual(['2023', '2024', '2025'])
  })

  it('zeigt die Abende eines Jahres', () => {
    expect(attendanceWindow(evenings, '2024', 4)).toEqual({ start: 2, end: 5, year: '2024' })
    expect(attendanceWindow(evenings, '2025', 4)).toEqual({ start: 5, end: 6, year: '2025' })
  })

  it('zeigt ohne Jahr oder bei einem Jahr ohne Abende die neuesten', () => {
    expect(attendanceWindow(evenings, undefined, 4)).toEqual({ start: 2, end: 6 })
    expect(attendanceWindow(evenings, '2019', 4)).toEqual({ start: 2, end: 6 })
    expect(attendanceWindow(evenings, undefined, 10)).toEqual({ start: 0, end: 6 })
  })
})

describe('Team-Filter', () => {
  const players = [
    { id: 1, teamId: 2, teamName: 'Strike Kings' },
    { id: 2, teamId: 1, teamName: 'Alle Neune' },
    { id: 3, teamId: 2, teamName: 'Strike Kings' },
    { id: 4, teamId: null, teamName: null },
  ]

  it('bietet die Teams mit Mitgliedern nach Name an und merkt, ob es Spieler ohne Team gibt', () => {
    expect(teamOptions(players)).toEqual({
      teams: [
        { id: 1, name: 'Alle Neune' },
        { id: 2, name: 'Strike Kings' },
      ],
      unassigned: true,
    })
    expect(teamOptions(players.slice(0, 3)).unassigned).toBe(false)
  })

  it('findet die Mitglieder eines Teams und die Spieler ohne Team', () => {
    expect([...teamMembers(players, 2)]).toEqual([1, 3])
    expect([...teamMembers(players, 'none')]).toEqual([4])
    expect(teamMembers(players, 9).size).toBe(0)
  })

  it('zählt die Anwesenden je Abend nur unter den gezeigten Spielern', () => {
    const calendar = buildAttendance(sampleHistory())
    const team = calendar.rows.filter((r) => r.id === 1 || r.id === 6)
    const counts = presentPerEvening(team, calendar.evenings.length)
    calendar.evenings.forEach((_, i) => {
      expect(counts[i]).toBe(team.filter((r) => r.visits.has(i)).length)
    })
    // Alle Spieler zusammen: dieselbe Zahl wie der Abend selbst
    expect(presentPerEvening(calendar.rows, calendar.evenings.length)).toEqual(calendar.evenings.map((e) => e.players))
  })
})

describe('Zeilen der Tabelle', () => {
  const rows = buildAttendance(sampleHistory()).rows

  it('zeigt ohne Auswahl die ersten, mit showAll alle', () => {
    expect(attendanceTableRows(rows, new Set(), false, 3)).toEqual({ rows: rows.slice(0, 3), hidden: rows.length - 3 })
    expect(attendanceTableRows(rows, new Set(), true, 3)).toEqual({ rows, hidden: 0 })
    expect(attendanceTableRows(rows, new Set(), false, 100)).toEqual({ rows, hidden: 0 })
  })

  it('zeigt mit Auswahl genau die ausgewählten, in der Reihenfolge der Quote', () => {
    const ids = new Set([rows[4].id, rows[1].id])
    expect(attendanceTableRows(rows, ids, false, 3).rows.map((r) => r.id)).toEqual([rows[1].id, rows[4].id])
  })

  it('übergeht Ausgewählte, die nicht (mehr) in den Zeilen stehen, etwa nach einem Teamwechsel', () => {
    expect(attendanceTableRows(rows, new Set([999]), false, 3).rows).toEqual(rows.slice(0, 3))
  })
})
