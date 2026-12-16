import type { ScoreHistoryEntry } from './types.ts'

/** Ein Spieler an einem Abend. */
export interface AttendanceCell {
  /** 0 = nicht da */
  games: number
  /** Schnitt an diesem Abend (nur wenn da) */
  average: number | null
  /** erstes Spiel des Spielers an diesem Abend, für den Link */
  firstGameId: number | null
  /** Abend liegt vor dem ersten Auftritt des Spielers */
  beforeFirst: boolean
}

/** Ein Abend, an dem der Spieler da war */
export interface Visit {
  games: number
  total: number
  firstGameId: number
}

export interface AttendanceRow {
  id: number
  name: string
  /**
   * Abende, an denen der Spieler da war (Stelle in AttendanceCalendar.evenings). Nur diese, nicht eine Zelle je Abend:
   * Über 20 Jahre und Hunderte Spieler wären das hunderttausende Zellen, angezeigt wird nur ein Ausschnitt
   * (attendanceCell).
   */
  visits: Map<number, Visit>
  /** Stelle des ersten Abends, an dem der Spieler da war */
  first: number
  /** Abende dabei */
  present: number
  /** Abende seit dem ersten Auftritt (einschließlich) */
  possible: number
  /** present / possible */
  rate: number
  /** Abende in Folge bis zum letzten Abend */
  currentStreak: number
  longestStreak: number
}

export interface AttendanceEvening {
  date: string
  players: number
  games: number
  firstGameId: number
}

export interface AttendanceCalendar {
  /** chronologisch, der älteste zuerst */
  evenings: AttendanceEvening[]
  /** nach Quote sortiert, die treuesten zuerst */
  rows: AttendanceRow[]
}

/**
 * Anwesenheit je Spieler und Abend (= Spieltag mit mindestens einem abgeschlossenen Spiel).
 * Die Quote zählt erst ab dem ersten Auftritt eines Spielers, damit Neue nicht schlecht dastehen.
 */
export function buildAttendance(history: ScoreHistoryEntry[]): AttendanceCalendar {
  const dates = [...new Set(history.map((e) => e.playedOn))].sort()
  const dateIndex = new Map(dates.map((d, i) => [d, i]))

  // Ein Durchlauf über die Historie (nicht je Abend die ganze Historie: bei Hunderten Abenden zu langsam).
  const perDate = dates.map(() => ({ players: new Set<number>(), games: new Set<number>(), firstGameId: Infinity }))
  for (const e of history) {
    const d = perDate[dateIndex.get(e.playedOn)!]
    d.players.add(e.playerId)
    d.games.add(e.gameId)
    d.firstGameId = Math.min(d.firstGameId, e.gameId)
  }
  const evenings: AttendanceEvening[] = dates.map((date, i) => ({
    date,
    players: perDate[i].players.size,
    games: perDate[i].games.size,
    firstGameId: perDate[i].firstGameId,
  }))

  const byPlayer = new Map<number, { name: string; visits: Map<number, Visit> }>()
  for (const e of history) {
    let p = byPlayer.get(e.playerId)
    if (!p) byPlayer.set(e.playerId, (p = { name: e.playerName, visits: new Map() }))
    const index = dateIndex.get(e.playedOn)!
    const visit = p.visits.get(index)
    if (visit) {
      visit.games++
      visit.total += e.score
      visit.firstGameId = Math.min(visit.firstGameId, e.gameId)
    } else {
      p.visits.set(index, { games: 1, total: e.score, firstGameId: e.gameId })
    }
  }

  const rows = [...byPlayer.entries()].map(([id, { name, visits }]): AttendanceRow => {
    const attended = [...visits.keys()].sort((a, b) => a - b)
    const first = attended[0]

    // Serien: aufeinanderfolgende Abende; die aktuelle endet am letzten Abend des Zeitraums.
    let longest = 0
    let run = 0
    attended.forEach((index, i) => {
      run = i > 0 && attended[i - 1] === index - 1 ? run + 1 : 1
      longest = Math.max(longest, run)
    })
    const current = attended[attended.length - 1] === dates.length - 1 ? run : 0
    const present = attended.length
    const possible = dates.length - first

    return { id, name, visits, first, present, possible, rate: present / possible, currentStreak: current, longestStreak: longest }
  })

  rows.sort((a, b) => b.rate - a.rate || b.present - a.present || a.name.localeCompare(b.name, 'de'))
  return { evenings, rows }
}

/** Zelle eines Spielers am Abend mit der Stelle `index` in AttendanceCalendar.evenings */
export function attendanceCell(row: AttendanceRow, index: number): AttendanceCell {
  const visit = row.visits.get(index)
  if (!visit) return { games: 0, average: null, firstGameId: null, beforeFirst: index < row.first }
  return { games: visit.games, average: Math.round((visit.total / visit.games) * 10) / 10, firstGameId: visit.firstGameId, beforeFirst: false }
}
