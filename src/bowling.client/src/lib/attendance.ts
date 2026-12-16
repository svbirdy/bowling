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

export interface AttendanceRow {
  id: number
  name: string
  /** eine Zelle je Abend, gleiche Reihenfolge wie AttendanceCalendar.evenings */
  cells: AttendanceCell[]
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

  const byPlayer = new Map<number, { name: string; entries: ScoreHistoryEntry[] }>()
  for (const e of history) {
    const p = byPlayer.get(e.playerId) ?? { name: e.playerName, entries: [] }
    p.entries.push(e)
    byPlayer.set(e.playerId, p)
  }

  const rows = [...byPlayer.entries()].map(([id, { name, entries }]): AttendanceRow => {
    const perEvening = dates.map(() => ({ scores: [] as number[], firstGameId: null as number | null }))
    for (const e of entries) {
      const slot = perEvening[dateIndex.get(e.playedOn)!]
      slot.scores.push(e.score)
      slot.firstGameId = slot.firstGameId === null ? e.gameId : Math.min(slot.firstGameId, e.gameId)
    }
    const first = perEvening.findIndex((s) => s.scores.length > 0)

    const cells = perEvening.map((s, i) => ({
      games: s.scores.length,
      average: s.scores.length ? Math.round((s.scores.reduce((a, b) => a + b, 0) / s.scores.length) * 10) / 10 : null,
      firstGameId: s.firstGameId,
      beforeFirst: i < first,
    }))

    let longest = 0
    let run = 0
    for (const c of cells) {
      run = c.games > 0 ? run + 1 : 0
      longest = Math.max(longest, run)
    }
    const present = cells.filter((c) => c.games > 0).length
    const possible = dates.length - first

    return { id, name, cells, present, possible, rate: present / possible, currentStreak: run, longestStreak: longest }
  })

  rows.sort((a, b) => b.rate - a.rate || b.present - a.present || a.name.localeCompare(b.name, 'de'))
  return { evenings, rows }
}
