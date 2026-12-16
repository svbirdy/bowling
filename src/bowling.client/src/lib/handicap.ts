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
const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length
const round1 = (v: number) => Math.round(v * 10) / 10

/** Handicap-Wertung im Zeitraum, nach Schnitt mit Handicap sortiert (Spieler ohne gewertete Spiele zuletzt). */
export function handicapStandings(history: ScoreHistoryEntry[], range: DateRange, s: HandicapSettings): HandicapRow[] {
  const games = applyHandicap(history, s)
  const inPeriod = games.filter((g) => inRange(g.playedOn, range))

  // Siege nach Handicap je Spiel.
  const wins = new Map<number, number>()
  const byGame = new Map<number, HandicapGame[]>()
  for (const g of inPeriod) if (g.handicap !== null) pushTo(byGame, g.gameId, g)
  for (const entries of byGame.values()) {
    if (entries.length < 2) continue
    const best = Math.max(...entries.map((g) => g.score + g.handicap!))
    for (const g of entries) if (g.score + g.handicap! === best) wins.set(g.playerId, (wins.get(g.playerId) ?? 0) + 1)
  }

  // Einmal nach Spielern gruppieren statt je Spieler die ganze Historie zu durchsuchen: Über viele Jahre und hunderte
  // Spieler wäre das sonst Spieler × Ergebnisse.
  const ownGames = new Map<number, HandicapGame[]>()
  for (const g of inPeriod) pushTo(ownGames, g.playerId, g)
  const totals = new Map<number, { sum: number; games: number }>()
  for (const e of history) {
    const t = totals.get(e.playerId)
    if (t) {
      t.sum += e.score
      t.games++
    } else totals.set(e.playerId, { sum: e.score, games: 1 })
  }

  const rows = [...ownGames].map(([playerId, own]): HandicapRow => {
    const rated = own.filter((g) => g.handicap !== null)
    const total = totals.get(playerId)!
    const overallAverage = total.sum / total.games
    return {
      playerId,
      playerName: own[own.length - 1].playerName,
      games: own.length,
      rated: rated.length,
      scratchAverage: round1(mean(own.map((g) => g.score))),
      ratedScratchAverage: rated.length ? round1(mean(rated.map((g) => g.score))) : null,
      averageHandicap: rated.length ? round1(mean(rated.map((g) => g.handicap!))) : null,
      handicapAverage: rated.length ? round1(mean(rated.map((g) => g.score + g.handicap!))) : null,
      wins: wins.get(playerId) ?? 0,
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
