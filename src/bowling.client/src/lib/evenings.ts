import type { ScoreHistoryEntry } from './types.ts'

export interface EveningPlayer {
  id: number
  name: string
  /** Ergebnis je Spiel des Abends; null = nicht mitgespielt */
  scores: (number | null)[]
  games: number
  total: number
  average: number
  /** Platz nach Schnitt des Abends; Gleichstand teilt sich den Platz */
  rank: number
}

export interface Evening {
  /** ISO-Datum (YYYY-MM-DD) */
  date: string
  /** Spiele des Abends in Reihenfolge */
  gameIds: number[]
  /** nach Platz sortiert */
  players: EveningPlayer[]
  /** Schnitt aller Ergebnisse des Abends */
  average: number
  /** bestes Ergebnis je Spiel */
  bestPerGame: number[]
}

const round1 = (v: number) => Math.round(v * 10) / 10
const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length

/** Alle Abende (= Spieltage), der neueste zuerst. history ist nach Datum und Spiel sortiert. */
export function buildEvenings(history: ScoreHistoryEntry[]): Evening[] {
  const byDate = new Map<string, ScoreHistoryEntry[]>()
  for (const e of history) byDate.set(e.playedOn, [...(byDate.get(e.playedOn) ?? []), e])

  return [...byDate.entries()]
    .map(([date, entries]) => {
      const gameIds = [...new Set(entries.map((e) => e.gameId))]
      const index = new Map(gameIds.map((id, i) => [id, i]))

      const players = new Map<number, EveningPlayer>()
      for (const e of entries) {
        let p = players.get(e.playerId)
        if (!p) {
          p = { id: e.playerId, name: e.playerName, scores: gameIds.map(() => null), games: 0, total: 0, average: 0, rank: 0 }
          players.set(e.playerId, p)
        }
        p.scores[index.get(e.gameId)!] = e.score
        p.games++
        p.total += e.score
      }

      const list = [...players.values()]
      for (const p of list) p.average = round1(p.total / p.games)
      list.sort((a, b) => b.average - a.average || b.games - a.games || a.name.localeCompare(b.name, 'de'))
      for (const p of list) p.rank = 1 + list.filter((o) => o.average > p.average).length

      return {
        date,
        gameIds,
        players: list,
        average: round1(mean(entries.map((e) => e.score))),
        bestPerGame: gameIds.map((id) => Math.max(...entries.filter((e) => e.gameId === id).map((e) => e.score))),
      }
    })
    .sort((a, b) => b.date.localeCompare(a.date))
}

/** Höchstens so viele Stufen; spätere Spiele werden in der letzten zusammengefasst („4. Spiel und später“). */
export const MAX_GAME_NUMBER = 4

export interface GameNumberStat {
  /** 1-basiert; die letzte Stufe umfasst auch spätere Spiele */
  number: number
  /** Anzahl Ergebnisse */
  count: number
  /** mittlere Abweichung vom eigenen Abendschnitt in Punkten */
  deviation: number
  /** mittleres Ergebnis */
  average: number
  /**
   * Zufallsbereich der Abweichung (zwei Standardfehler): Liegt |deviation| darunter, ist der Unterschied
   * nicht von Zufall zu unterscheiden.
   */
  margin: number
}

/**
 * Wie verändert sich die Leistung im Laufe eines Abends? Für jeden Spieler und Abend mit mindestens zwei Spielen
 * wird jedes Ergebnis mit dem eigenen Schnitt dieses Abends verglichen – so fallen Unterschiede zwischen starken
 * und schwachen Spielern heraus. Gezählt wird das wievielte Spiel des Spielers an diesem Abend.
 */
export function gameNumberEffect(evenings: Evening[], playerId: number | null): GameNumberStat[] {
  const buckets = Array.from({ length: MAX_GAME_NUMBER }, () => ({ deviations: [] as number[], scores: [] as number[] }))

  for (const evening of evenings) {
    for (const p of evening.players) {
      if (playerId !== null && p.id !== playerId) continue
      if (p.games < 2) continue
      const own = p.scores.filter((s): s is number => s !== null)
      const evMean = mean(own)
      own.forEach((score, i) => {
        const bucket = buckets[Math.min(i, MAX_GAME_NUMBER - 1)]
        bucket.deviations.push(score - evMean)
        bucket.scores.push(score)
      })
    }
  }

  return buckets
    .map((b, i) => ({
      number: i + 1,
      count: b.scores.length,
      deviation: b.scores.length ? round1(mean(b.deviations)) : 0,
      average: b.scores.length ? round1(mean(b.scores)) : 0,
      margin: round1(2 * standardError(b.deviations)),
    }))
    .filter((s) => s.count > 0)
}

function standardError(values: number[]): number {
  if (values.length < 2) return Infinity
  const m = mean(values)
  const variance = values.reduce((sum, v) => sum + (v - m) ** 2, 0) / (values.length - 1)
  return Math.sqrt(variance / values.length)
}
