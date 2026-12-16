import type { ScoreHistoryEntry } from './types.ts'

export interface EveningPlayer {
  id: number
  name: string
  /** Ergebnis je Runde des Abends; null = nicht mitgespielt */
  scores: (number | null)[]
  /** Spiel je Runde (für Links); null = nicht mitgespielt */
  gameIds: (number | null)[]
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
  /**
   * Spiele je Runde: Auf einer Bahn ist jedes Spiel eine Runde; spielen mehrere Bahnen parallel, gehören ihre Spiele zur
   * selben Runde. Jeder Spieler hat höchstens ein Ergebnis je Runde.
   */
  rounds: number[][]
  /** nach Platz sortiert */
  players: EveningPlayer[]
  /** Schnitt aller Ergebnisse des Abends */
  average: number
  /** bestes Ergebnis je Runde */
  bestPerRound: number[]
}

const round1 = (v: number) => Math.round(v * 10) / 10
const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length

/** Ein Abend ohne Auswertung: genug für Auswahllisten. Den vollständigen Abend liefert buildEvening. */
export interface EveningEntries {
  /** ISO-Datum (YYYY-MM-DD) */
  date: string
  /** Anzahl Spiele des Abends */
  games: number
  /** Ergebnisse des Abends, nach Spiel sortiert */
  entries: ScoreHistoryEntry[]
}

/**
 * Ergebnisse je Abend (= Spieltag), der neueste zuerst. Billig, auch über 20 Jahre: Ausgewertet wird nur der Abend,
 * der angezeigt wird (buildEvening).
 */
export function groupEvenings(history: ScoreHistoryEntry[]): EveningEntries[] {
  const byDate = new Map<string, EveningEntries>()
  for (const e of history) {
    let day = byDate.get(e.playedOn)
    if (!day) byDate.set(e.playedOn, (day = { date: e.playedOn, games: 0, entries: [] }))
    if (day.entries.at(-1)?.gameId !== e.gameId) day.games++
    day.entries.push(e)
  }
  const days = [...byDate.values()]
  // Die Historie kommt nach Datum und Spiel sortiert; sonst hier ordnen, damit Zählung und Reihenfolge stimmen.
  for (const day of days) {
    if (day.entries.some((e, i) => i > 0 && e.gameId < day.entries[i - 1].gameId)) {
      day.entries.sort((a, b) => a.gameId - b.gameId)
      day.games = new Set(day.entries.map((e) => e.gameId)).size
    }
  }
  return days.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
}

/** Alle Abende vollständig ausgewertet, der neueste zuerst. */
export function buildEvenings(history: ScoreHistoryEntry[]): Evening[] {
  return groupEvenings(history).map(buildEvening)
}

/** Ein Abend vollständig ausgewertet: Runden, Ergebnisse je Spieler, Plätze und Bestwerte. */
export function buildEvening({ date, entries }: EveningEntries): Evening {
  const gameIds = [...new Set(entries.map((e) => e.gameId))]
  const round = assignRounds(entries, gameIds)
  const rounds: number[][] = []
  for (const id of gameIds) (rounds[round.get(id)!] ??= []).push(id)

  const players = new Map<number, EveningPlayer>()
  for (const e of entries) {
    let p = players.get(e.playerId)
    if (!p) {
      p = { id: e.playerId, name: e.playerName, scores: rounds.map(() => null), gameIds: rounds.map(() => null), games: 0, total: 0, average: 0, rank: 0 }
      players.set(e.playerId, p)
    }
    p.scores[round.get(e.gameId)!] = e.score
    p.gameIds[round.get(e.gameId)!] = e.gameId
    p.games++
    p.total += e.score
  }

  const list = [...players.values()]
  for (const p of list) p.average = round1(p.total / p.games)
  list.sort((a, b) => b.average - a.average || b.games - a.games || a.name.localeCompare(b.name, 'de'))
  // Sortiert: Der Platz ist 1 + Anzahl besserer Schnitte, also die Stelle des ersten mit gleichem Schnitt.
  list.forEach((p, i) => (p.rank = i > 0 && list[i - 1].average === p.average ? list[i - 1].rank : i + 1))

  return {
    date,
    gameIds,
    rounds,
    players: list,
    average: round1(mean(entries.map((e) => e.score))),
    bestPerRound: rounds.map((_, r) => Math.max(...list.map((p) => p.scores[r] ?? -1))),
  }
}

/** Ergebnisse eines Spielers an einem Abend in Spielreihenfolge */
export interface PlayerEvening {
  id: number
  name: string
  scores: number[]
}

/**
 * Alle Spieler-Abende mit mindestens zwei Spielen, für „Im Laufe des Abends“. Die Spiele eines Spielers stehen in der
 * Reihenfolge seiner Runden (buildEvening vergibt sie je Spieler aufsteigend nach Spiel).
 */
export function multiGameEvenings(evenings: EveningEntries[]): PlayerEvening[] {
  const result: PlayerEvening[] = []
  for (const evening of evenings) {
    const byPlayer = new Map<number, PlayerEvening>()
    for (const e of evening.entries) {
      const p = byPlayer.get(e.playerId)
      if (p) p.scores.push(e.score)
      else byPlayer.set(e.playerId, { id: e.playerId, name: e.playerName, scores: [e.score] })
    }
    for (const p of byPlayer.values()) if (p.scores.length > 1) result.push(p)
  }
  return result
}

/**
 * Runde je Spiel (ab 0), Spiele nach Id: eins nach dem letzten Spiel, das einer seiner Spieler an dem Abend schon hatte.
 * Auf einer Bahn ergibt das die Reihenfolge der Spiele, bei parallelen Bahnen landen gleichzeitige Spiele in derselben Runde.
 */
function assignRounds(entries: ScoreHistoryEntry[], gameIds: number[]): Map<number, number> {
  const playersOf = new Map<number, number[]>()
  for (const e of entries) {
    const list = playersOf.get(e.gameId)
    if (list) list.push(e.playerId)
    else playersOf.set(e.gameId, [e.playerId])
  }
  const played = new Map<number, number>()
  const round = new Map<number, number>()
  for (const id of [...gameIds].sort((a, b) => a - b)) {
    const players = playersOf.get(id)!
    const r = Math.max(...players.map((p) => played.get(p) ?? 0))
    round.set(id, r)
    for (const p of players) played.set(p, r + 1)
  }
  return round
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
export function gameNumberEffect(playerEvenings: PlayerEvening[], playerId: number | null): GameNumberStat[] {
  const buckets = Array.from({ length: MAX_GAME_NUMBER }, () => ({ deviations: [] as number[], scores: [] as number[] }))

  for (const p of playerEvenings) {
    if (playerId !== null && p.id !== playerId) continue
    const evMean = mean(p.scores)
    p.scores.forEach((score, i) => {
      const bucket = buckets[Math.min(i, MAX_GAME_NUMBER - 1)]
      bucket.deviations.push(score - evMean)
      bucket.scores.push(score)
    })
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
