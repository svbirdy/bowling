import { colorShare, duelShare } from './headToHead.ts'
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

/**
 * Ergebnisse je Spiel, nur für die Spiele dieses Spielers: Über 20 Jahre hat die Historie hunderttausende Einträge,
 * ein Spieler aber nur wenige tausend Spiele.
 */
function gamesOf(history: ScoreHistoryEntry[], playerId: number): Map<number, ScoreHistoryEntry[]> {
  const byGame = new Map<number, ScoreHistoryEntry[]>()
  for (const e of history) if (e.playerId === playerId) byGame.set(e.gameId, [])
  for (const e of history) byGame.get(e.gameId)?.push(e)
  return byGame
}

/** Alle Spiele eines Spielers, chronologisch (history ist chronologisch sortiert). */
export function playerGames(history: ScoreHistoryEntry[], playerId: number): PlayerGame[] {
  const byGame = gamesOf(history, playerId)

  return history
    .filter((e) => e.playerId === playerId)
    .map((e) => {
      const entries = byGame.get(e.gameId)!
      return {
        gameId: e.gameId,
        playedOn: e.playedOn,
        score: e.score,
        rank: 1 + entries.filter((o) => o.score > e.score).length,
        participants: entries.length,
      }
    })
}

/**
 * Bilanz gegen jeden Gegner, die häufigsten Gegner zuerst. Rechnet nur die Spiele dieses Spielers durch, nicht die
 * Duelle aller Spieler untereinander (wie der Reiter Duelle): Über viele Jahre wären das hunderttausende Begegnungen.
 */
export function opponentRecords(history: ScoreHistoryEntry[], playerId: number): OpponentRecord[] {
  const byGame = gamesOf(history, playerId)

  interface Tally {
    name: string
    wins: number
    losses: number
    ties: number
    games: number
    own: number
    opponent: number
    lastPlayedOn: string
  }
  const tallies = new Map<number, Tally>()
  // history ist chronologisch sortiert: Der zuletzt gesehene Name und Tag sind die neuesten.
  for (const entries of byGame.values()) {
    const me = entries.find((e) => e.playerId === playerId)
    if (!me) continue
    for (const o of entries) {
      if (o.playerId === playerId) continue
      let t = tallies.get(o.playerId)
      if (!t) tallies.set(o.playerId, (t = { name: o.playerName, wins: 0, losses: 0, ties: 0, games: 0, own: 0, opponent: 0, lastPlayedOn: o.playedOn }))
      if (me.score > o.score) t.wins++
      else if (me.score < o.score) t.losses++
      else t.ties++
      t.games++
      t.own += me.score
      t.opponent += o.score
      t.name = o.playerName
      t.lastPlayedOn = o.playedOn
    }
  }

  const mean = (sum: number, count: number) => Math.round((sum / count) * 10) / 10
  return [...tallies]
    .map(([id, t]) => ({
      id,
      name: t.name,
      games: t.games,
      wins: t.wins,
      losses: t.losses,
      ties: t.ties,
      share: duelShare(t),
      colorShare: colorShare(t),
      averageOwn: mean(t.own, t.games),
      averageOpponent: mean(t.opponent, t.games),
      lastPlayedOn: t.lastPlayedOn,
    }))
    .sort((a, b) => b.games - a.games || a.name.localeCompare(b.name, 'de'))
}

/** Schnitt aller Ergebnisse (aller Spieler) im Zeitraum. */
export function overallAverage(history: ScoreHistoryEntry[]): number | null {
  if (history.length === 0) return null
  return Math.round((history.reduce((sum, e) => sum + e.score, 0) / history.length) * 10) / 10
}
