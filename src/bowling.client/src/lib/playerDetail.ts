import { buildHeadToHead, colorShare, duelShare } from './headToHead.ts'
import type { ScoreHistoryEntry } from './types.ts'

/** Ein Spiel aus Sicht eines Spielers, mit Platzierung unter allen Teilnehmern. */
export interface PlayerGame {
  gameId: number
  playedOn: string
  score: number
  /** 1 = bestes Ergebnis im Spiel; Gleichstand teilt sich den Platz */
  rank: number
  participants: number
}

/** Bilanz gegen einen Gegner aus allen gemeinsamen Spielen. */
export interface OpponentRecord {
  id: number
  name: string
  games: number
  wins: number
  losses: number
  ties: number
  /** Anteil gewonnener Duelle, 0–1 (Unentschieden zählen halb) */
  share: number
  /** gedämpfter Anteil für die Einfärbung */
  colorShare: number
  averageOwn: number
  averageOpponent: number
  lastPlayedOn: string
}

/** Alle Spiele eines Spielers, chronologisch (history ist chronologisch sortiert). */
export function playerGames(history: ScoreHistoryEntry[], playerId: number): PlayerGame[] {
  const byGame = new Map<number, number[]>()
  for (const e of history) byGame.set(e.gameId, [...(byGame.get(e.gameId) ?? []), e.score])

  return history
    .filter((e) => e.playerId === playerId)
    .map((e) => {
      const scores = byGame.get(e.gameId)!
      return {
        gameId: e.gameId,
        playedOn: e.playedOn,
        score: e.score,
        rank: 1 + scores.filter((s) => s > e.score).length,
        participants: scores.length,
      }
    })
}

/** Bilanz gegen jeden Gegner, die häufigsten Gegner zuerst. */
export function opponentRecords(history: ScoreHistoryEntry[], playerId: number): OpponentRecord[] {
  const h2h = buildHeadToHead(history)
  return h2h.players
    .filter((p) => p.id !== playerId)
    .flatMap((p) => {
      const r = h2h.pair(playerId, p.id)
      if (!r || r.meetings.length === 0) return []
      const mean = (values: number[]) => Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10
      return [
        {
          id: p.id,
          name: p.name,
          games: r.meetings.length,
          wins: r.wins,
          losses: r.losses,
          ties: r.ties,
          share: duelShare(r),
          colorShare: colorShare(r),
          averageOwn: mean(r.meetings.map((m) => m.scoreA)),
          averageOpponent: mean(r.meetings.map((m) => m.scoreB)),
          lastPlayedOn: r.meetings[r.meetings.length - 1].playedOn,
        },
      ]
    })
    .sort((a, b) => b.games - a.games || a.name.localeCompare(b.name, 'de'))
}

/** Schnitt aller Ergebnisse (aller Spieler) im Zeitraum. */
export function overallAverage(history: ScoreHistoryEntry[]): number | null {
  if (history.length === 0) return null
  return Math.round((history.reduce((sum, e) => sum + e.score, 0) / history.length) * 10) / 10
}
