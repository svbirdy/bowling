import { combineFrameStats, summarizeFrames } from './frameStats.ts'
import type { PlayerFrameStats, ScoreHistoryEntry } from './types.ts'

/** Mindestzahl abgeschlossener Spiele, damit ein Profil aussagekräftig ist. */
export const MIN_GAMES = 3

export interface ProfileAxis {
  key: keyof ProfileValues
  label: string
  /** Wert, der 0 auf der Achse entspricht */
  min: number
  /** Wert, der 100 auf der Achse entspricht */
  max: number
  /** Niedrig ist besser (z. B. Schwankung): Achse wird umgedreht. */
  invert?: boolean
  format: (value: number) => string
  hint: string
}

export interface ProfileValues {
  average: number
  strikeRate: number
  spareConversion: number
  firstBall: number
  /** Standardabweichung der Ergebnisse */
  spread: number
  /** Anteil gewonnener Spiele unter denen mit mindestens zwei Teilnehmern */
  winRate: number
}

export interface PlayerProfile {
  playerId: number
  playerName: string
  games: number
  values: ProfileValues
}

const pct = (v: number) => `${Math.round(v * 100)} %`
const num = (v: number) => v.toLocaleString('de-DE', { maximumFractionDigits: 1 })

/**
 * Feste Bereiche je Achse (passend für Hobby-Bowling). Feste statt relativer Bereiche halten die Form eines Spielers
 * stabil, wenn Spieler hinzukommen; Werte außerhalb werden an den Rand gesetzt.
 */
export const PROFILE_AXES: ProfileAxis[] = [
  { key: 'average', label: 'Schnitt', min: 80, max: 200, format: num, hint: 'Durchschnittliche Punktzahl' },
  { key: 'strikeRate', label: 'Strikes', min: 0, max: 0.4, format: pct, hint: 'Strike-Quote: Strikes je Wurf auf volle Pins, inkl. 10. Frame' },
  { key: 'spareConversion', label: 'Spares', min: 0, max: 0.7, format: pct, hint: 'Spare-Quote: abgeräumte Restpins je Spare-Chance' },
  { key: 'firstBall', label: 'Erster Wurf', min: 5, max: 9, format: (v) => `${num(v)} Pins`, hint: 'Ø umgeworfene Pins im ersten Wurf' },
  { key: 'spread', label: 'Konstanz', min: 15, max: 35, invert: true, format: (v) => `± ${num(v)}`, hint: 'Standardabweichung der Ergebnisse – je kleiner, desto konstanter' },
  { key: 'winRate', label: 'Siege', min: 0, max: 0.6, format: pct, hint: 'Siegquote in Spielen mit mindestens zwei Teilnehmern' },
]

/** Wert → Position 0–100 auf der Achse. */
export function axisPosition(axis: ProfileAxis, value: number): number {
  const t = (value - axis.min) / (axis.max - axis.min)
  return Math.round(Math.min(1, Math.max(0, axis.invert ? 1 - t : t)) * 100)
}

function standardDeviation(values: number[]): number {
  if (values.length < 2) return 0
  const mean = values.reduce((a, b) => a + b, 0) / values.length
  return Math.sqrt(values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / (values.length - 1))
}

/** Siege und Spiele mit Gegnern je Spieler (Gleichstand zählt für alle Besten). */
function winCounts(history: ScoreHistoryEntry[]) {
  const byGame = new Map<number, ScoreHistoryEntry[]>()
  for (const e of history) byGame.set(e.gameId, [...(byGame.get(e.gameId) ?? []), e])

  const counts = new Map<number, { played: number; won: number }>()
  for (const entries of byGame.values()) {
    if (entries.length < 2) continue
    const best = Math.max(...entries.map((e) => e.score))
    for (const e of entries) {
      const c = counts.get(e.playerId) ?? { played: 0, won: 0 }
      c.played++
      if (e.score === best) c.won++
      counts.set(e.playerId, c)
    }
  }
  return counts
}

function profileValues(frames: PlayerFrameStats, scores: number[], wins: { played: number; won: number } | undefined): ProfileValues {
  const summary = summarizeFrames(frames)
  return {
    average: scores.reduce((a, b) => a + b, 0) / Math.max(1, scores.length),
    strikeRate: summary.strikeRate,
    spareConversion: summary.spareConversion,
    firstBall: summary.firstBallAverage,
    spread: standardDeviation(scores),
    winRate: wins && wins.played > 0 ? wins.won / wins.played : 0,
  }
}

/** Profile aller Spieler mit mindestens {@link MIN_GAMES} Spielen, nach Schnitt absteigend, plus Gruppenschnitt. */
export function buildProfiles(frames: PlayerFrameStats[], history: ScoreHistoryEntry[]): { players: PlayerProfile[]; group: ProfileValues | null } {
  const wins = winCounts(history)
  const scoresByPlayer = new Map<number, number[]>()
  for (const e of history) scoresByPlayer.set(e.playerId, [...(scoresByPlayer.get(e.playerId) ?? []), e.score])

  const players = frames
    .filter((f) => f.games >= MIN_GAMES)
    .map((f) => ({
      playerId: f.playerId,
      playerName: f.playerName,
      games: f.games,
      values: profileValues(f, scoresByPlayer.get(f.playerId) ?? [], wins.get(f.playerId)),
    }))
    .sort((a, b) => b.values.average - a.values.average)

  if (players.length === 0) return { players, group: null }

  // Gruppe: Frame-Werte über alle Spielzettel; Schnitt, Schwankung und Siegquote als Mittel der Spieler.
  const included = new Set(players.map((p) => p.playerId))
  const combined = summarizeFrames(combineFrameStats(frames.filter((f) => included.has(f.playerId))))
  const mean = (key: keyof ProfileValues) => players.reduce((sum, p) => sum + p.values[key], 0) / players.length
  return {
    players,
    group: {
      average: mean('average'),
      strikeRate: combined.strikeRate,
      spareConversion: combined.spareConversion,
      firstBall: combined.firstBallAverage,
      spread: mean('spread'),
      winRate: mean('winRate'),
    },
  }
}
