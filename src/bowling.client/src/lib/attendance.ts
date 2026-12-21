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

/** Jahre mit Abenden (YYYY), das älteste zuerst */
export function attendanceYears(evenings: readonly AttendanceEvening[]): string[] {
  return [...new Set(evenings.map((e) => e.date.slice(0, 4)))]
}

/** Ausschnitt des Kalenders: Stellen in AttendanceCalendar.evenings, end ausschließlich */
export interface AttendanceWindow {
  start: number
  end: number
  /** gezeigtes Jahr; fehlt bei den neuesten Abenden */
  year?: string
}

/**
 * Welche Abende der Kalender zeigt: die eines Jahres oder ohne (gültiges) Jahr die neuesten `size`. Ein Jahr ohne
 * Abende im Zeitraum (etwa ein alter Link) zeigt ebenfalls die neuesten.
 */
export function attendanceWindow(evenings: readonly AttendanceEvening[], year: string | undefined, size: number): AttendanceWindow {
  const start = year === undefined ? -1 : evenings.findIndex((e) => e.date.startsWith(year))
  if (start < 0) return { start: Math.max(0, evenings.length - size), end: evenings.length }
  let end = start
  while (end < evenings.length && evenings[end].date.startsWith(year!)) end++
  return { start, end, year }
}

/** Team zur Auswahl im Filter */
export interface TeamOption {
  id: number
  name: string
}

interface TeamMembership {
  id: number
  teamId: number | null
  teamName: string | null
}

/** Teams mit Mitgliedern (nach Name) und ob es Spieler ohne Team gibt, nach der aktuellen Zuordnung der Spieler. */
export function teamOptions(players: readonly TeamMembership[]): { teams: TeamOption[]; unassigned: boolean } {
  const teams = new Map<number, string>()
  let unassigned = false
  for (const p of players) {
    if (p.teamId === null) unassigned = true
    else teams.set(p.teamId, p.teamName ?? '')
  }
  return {
    teams: [...teams].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, 'de')),
    unassigned,
  }
}

/** Ids der Spieler im Team, bei 'none' der Spieler ohne Team (aktuelle Zuordnung, wie im Reiter Teams). */
export function teamMembers(players: readonly TeamMembership[], team: number | 'none'): Set<number> {
  return new Set(players.filter((p) => p.teamId === (team === 'none' ? null : team)).map((p) => p.id))
}

/** Anwesende je Abend unter den gegebenen Zeilen (Stelle wie in AttendanceCalendar.evenings) */
export function presentPerEvening(rows: readonly AttendanceRow[], evenings: number): number[] {
  const counts = Array.from({ length: evenings }, () => 0)
  for (const r of rows) for (const index of r.visits.keys()) counts[index]++
  return counts
}

/**
 * Zeilen der Tabelle: mit Auswahl genau die ausgewählten (in der Reihenfolge der Quote), sonst die ersten `limit`
 * oder mit showAll alle. hidden: so viele fehlen ohne showAll.
 */
export function attendanceTableRows(
  rows: readonly AttendanceRow[],
  selected: ReadonlySet<number>,
  showAll: boolean,
  limit: number,
): { rows: AttendanceRow[]; hidden: number } {
  const picked = rows.filter((r) => selected.has(r.id))
  if (picked.length > 0) return { rows: picked, hidden: 0 }
  if (showAll || rows.length <= limit) return { rows: [...rows], hidden: 0 }
  return { rows: rows.slice(0, limit), hidden: rows.length - limit }
}
