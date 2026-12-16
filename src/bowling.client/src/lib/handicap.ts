import type { DateRange } from './dateRange.ts'
import type { ScoreHistoryEntry } from './types.ts'
import { pushTo } from './group.ts'

export interface HandicapSettings {
  /** Bezugswert: Wer im Schnitt so viel spielt, bekommt kein Handicap. */
  base: number
  /** Anteil der Differenz zur Basis in Prozent */
  percent: number
  /** So viele frühere Spiele braucht ein Spieler für ein Handicap. */
  minGames: number
}

export const DEFAULT_HANDICAP: HandicapSettings = { base: 200, percent: 80, minGames: 3 }

/** Schnitt für das Handicap wie im offiziellen Regelwerk (USBC): Nachkommastellen werden abgeschnitten, nicht gerundet. */
export function handicapAverage(average: number): number {
  return Math.floor(average)
}

/**
 * Handicap aus einem Schnitt wie im offiziellen Regelwerk (USBC): (Basis − Schnitt ohne Nachkommastellen) × Prozent,
 * Nachkommastellen des Ergebnisses abgeschnitten, nie negativ.
 */
export function handicapFor(average: number, s: HandicapSettings): number {
  // Ganzzahlig rechnen, damit z. B. 57 × 80 / 100 nicht an Gleitkomma-Rundung scheitert.
  return Math.max(0, Math.floor(((s.base - handicapAverage(average)) * s.percent) / 100))
}

/** Ein Ergebnis mit dem Handicap, das an diesem Abend galt (null = noch zu wenige Spiele). */
export interface HandicapGame {
  gameId: number
  playedOn: string
  playerId: number
  playerName: string
  score: number
  handicap: number | null
  /** Schnitt vor diesem Abend ohne Nachkommastellen, aus dem das Handicap berechnet wurde */
  baseAverage: number | null
}

/**
 * Handicap je Ergebnis. Grundlage ist der Schnitt aller Spiele **vor** dem jeweiligen Abend – so steht das Handicap
 * schon vor dem ersten Wurf fest und das Ergebnis des Abends beeinflusst sein eigenes Handicap nicht.
 * history muss alle Spiele enthalten (nicht nur den Zeitraum) und chronologisch sortiert sein.
 */
export function applyHandicap(history: ScoreHistoryEntry[], s: HandicapSettings): HandicapGame[] {
  const totals = new Map<number, { sum: number; games: number }>()
  const result: HandicapGame[] = []

  let i = 0
  while (i < history.length) {
    // Alle Ergebnisse eines Abends mit dem Stand von vor dem Abend bewerten …
    const date = history[i].playedOn
    let j = i
    while (j < history.length && history[j].playedOn === date) j++
    const evening = history.slice(i, j)

    for (const e of evening) {
      const t = totals.get(e.playerId)
      const average = t && t.games >= s.minGames ? t.sum / t.games : null
      result.push({
        gameId: e.gameId,
        playedOn: e.playedOn,
        playerId: e.playerId,
        playerName: e.playerName,
        score: e.score,
        handicap: average === null ? null : handicapFor(average, s),
        baseAverage: average === null ? null : handicapAverage(average),
      })
    }
    // … und erst danach in den Schnitt aufnehmen.
    for (const e of evening) {
      const t = totals.get(e.playerId) ?? { sum: 0, games: 0 }
      t.sum += e.score
      t.games++
      totals.set(e.playerId, t)
    }
    i = j
  }
  return result
}

export interface HandicapRow {
  playerId: number
  playerName: string
  /** Spiele im Zeitraum */
  games: number
  /** davon mit Handicap gewertet */
  rated: number
  /** Schnitt ohne Handicap (alle Spiele im Zeitraum) */
  scratchAverage: number
  /** Schnitt der gewerteten Spiele ohne Handicap */
  ratedScratchAverage: number | null
  averageHandicap: number | null
  /** Schnitt der gewerteten Spiele inklusive Handicap */
  handicapAverage: number | null
  /** Siege nach Handicap in Spielen mit mindestens zwei gewerteten Spielern */
  wins: number
  /** Handicap für den nächsten Abend (aus allen bisherigen Spielen) */
  nextHandicap: number | null
  overallAverage: number
  overallGames: number
}

const inRange = (date: string, r: DateRange) => (!r.from || date >= r.from) && (!r.to || date <= r.to)
const round1 = (v: number) => Math.round(v * 10) / 10

/** Summen eines Spielers im Zeitraum */
interface Tally {
  name: string
  games: number
  scratch: number
  rated: number
  ratedScratch: number
  handicap: number
  withHandicap: number
  wins: number
}

/**
 * Handicap-Wertung im Zeitraum, nach Schnitt mit Handicap sortiert (Spieler ohne gewertete Spiele zuletzt).
 * Ein Durchlauf Abend für Abend wie applyHandicap, ohne ein Objekt je Ergebnis: Über 20 Jahre sind das
 * hunderttausende, und die Wertung wird bei jeder Änderung der Einstellungen neu berechnet.
 */
export function handicapStandings(history: ScoreHistoryEntry[], range: DateRange, s: HandicapSettings): HandicapRow[] {
  // Stand aller Spiele vor dem jeweiligen Abend; am Ende über die ganze Geschichte (für das nächste Handicap).
  const totals = new Map<number, { sum: number; games: number }>()
  const tallies = new Map<number, Tally>()

  let i = 0
  while (i < history.length) {
    const date = history[i].playedOn
    let j = i
    while (j < history.length && history[j].playedOn === date) j++

    if (inRange(date, range)) {
      // Gewertete Ergebnisse je Spiel des Abends, für die Siege nach Handicap.
      const ratedByGame = new Map<number, { playerId: number; total: number }[]>()
      for (let k = i; k < j; k++) {
        const e = history[k]
        const before = totals.get(e.playerId)
        const handicap = before && before.games >= s.minGames ? handicapFor(before.sum / before.games, s) : null

        let tally = tallies.get(e.playerId)
        if (!tally) {
          tally = { name: e.playerName, games: 0, scratch: 0, rated: 0, ratedScratch: 0, handicap: 0, withHandicap: 0, wins: 0 }
          tallies.set(e.playerId, tally)
        }
        tally.name = e.playerName
        tally.games++
        tally.scratch += e.score
        if (handicap !== null) {
          tally.rated++
          tally.ratedScratch += e.score
          tally.handicap += handicap
          tally.withHandicap += e.score + handicap
          pushTo(ratedByGame, e.gameId, { playerId: e.playerId, total: e.score + handicap })
        }
      }
      for (const entries of ratedByGame.values()) {
        if (entries.length < 2) continue
        const best = Math.max(...entries.map((g) => g.total))
        for (const g of entries) if (g.total === best) tallies.get(g.playerId)!.wins++
      }
    }

    // Erst nach dem Abend in den Schnitt aufnehmen.
    for (let k = i; k < j; k++) {
      const e = history[k]
      const t = totals.get(e.playerId)
      if (t) {
        t.sum += e.score
        t.games++
      } else totals.set(e.playerId, { sum: e.score, games: 1 })
    }
    i = j
  }

  const rows = [...tallies].map(([playerId, t]): HandicapRow => {
    const total = totals.get(playerId)!
    const overallAverage = total.sum / total.games
    return {
      playerId,
      playerName: t.name,
      games: t.games,
      rated: t.rated,
      scratchAverage: round1(t.scratch / t.games),
      ratedScratchAverage: t.rated ? round1(t.ratedScratch / t.rated) : null,
      averageHandicap: t.rated ? round1(t.handicap / t.rated) : null,
      handicapAverage: t.rated ? round1(t.withHandicap / t.rated) : null,
      wins: t.wins,
      nextHandicap: total.games >= s.minGames ? handicapFor(overallAverage, s) : null,
      overallAverage: round1(overallAverage),
      overallGames: total.games,
    }
  })

  return rows.sort(
    (a, b) =>
      (b.handicapAverage ?? -Infinity) - (a.handicapAverage ?? -Infinity) ||
      b.scratchAverage - a.scratchAverage ||
      a.playerName.localeCompare(b.playerName, 'de'),
  )
}
