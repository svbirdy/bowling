import { buildEvenings, type EveningPlayer } from './evenings.ts'
import type { Game, ScoreHistoryEntry } from './types.ts'
import { pushTo } from './group.ts'

export interface GameDay {
  /** ISO-Datum (YYYY-MM-DD) */
  date: string
  /** verschiedene Orte des Tages in Reihenfolge der Spiele */
  locations: string[]
  /** Spiele des Tages, das erste zuerst; number zählt ab 1 */
  games: { game: Game; number: number }[]
  /** Bester Schnitt des Tages aus abgeschlossenen Ergebnissen (bei Gleichstand mehrere); leer bei weniger als zwei Spielern */
  winners: EveningPlayer[]
  /** Schnitt aller abgeschlossenen Ergebnisse; null, wenn es noch keine gibt */
  average: number | null
}

/** Ein Spiel läuft, solange mindestens ein Spieler noch nicht fertig ist. */
export const isRunning = (game: Game) => game.entries.some((e) => !e.isComplete)

/** Fasst Spiele nach Spieltag zusammen, der neueste Tag zuerst. */
export function groupGameDays(games: Game[]): GameDay[] {
  const byDate = new Map<string, Game[]>()
  for (const g of games) pushTo(byDate, g.playedOn, g)

  return [...byDate.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([date, dayGames]) => {
      const ordered = [...dayGames].sort((a, b) => a.id - b.id)
      const history: ScoreHistoryEntry[] = ordered.flatMap((g) =>
        g.entries
          .filter((e) => e.isComplete)
          .map((e) => ({ gameId: g.id, playedOn: date, playerId: e.playerId, playerName: e.playerName, score: e.score })),
      )
      const evening = buildEvenings(history)[0]
      return {
        date,
        locations: [...new Set(ordered.map((g) => g.location?.trim()).filter((l): l is string => !!l))],
        games: ordered.map((game, i) => ({ game, number: i + 1 })),
        winners: evening && evening.players.length > 1 ? evening.players.filter((p) => p.rank === 1) : [],
        average: evening ? evening.average : null,
      }
    })
}
