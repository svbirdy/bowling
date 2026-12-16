import { combineFrameStats, summarizeFrames } from './frameStats.ts'
import type { PlayerFrameStatsWithScores, ScoreTotals } from './types.ts'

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

/** Stichproben-Standardabweichung aus Anzahl, Summe und Quadratsumme (ganze Zahlen, also ohne Rundungsprobleme). */
function standardDeviation(count: number, sum: number, sumOfSquares: number): number {
  if (count < 2) return 0
  return Math.sqrt(Math.max(0, (sumOfSquares - (sum * sum) / count) / (count - 1)))
}

function profileValues(frames: PlayerFrameStatsWithScores): ProfileValues {
  const summary = summarizeFrames(frames)
  const { sum, sumOfSquares, gamesWithOpponents, wins }: ScoreTotals = frames.scores
  return {
    average: sum / Math.max(1, frames.games),
    strikeRate: summary.strikeRate,
    spareConversion: summary.spareConversion,
    firstBall: summary.firstBallAverage,
    spread: standardDeviation(frames.games, sum, sumOfSquares),
    winRate: gamesWithOpponents > 0 ? wins / gamesWithOpponents : 0,
  }
}

/**
 * Profile aller Spieler mit mindestens {@link MIN_GAMES} Spielen, nach Schnitt absteigend, plus Gruppenschnitt. Die
 * Ergebnissummen liefert der Server mit der Frame-Statistik: Die Spielhistorie ist dafür nicht nötig.
 */
export function buildProfiles(frames: PlayerFrameStatsWithScores[]): { players: PlayerProfile[]; group: ProfileValues | null } {
  const players = frames
    .filter((f) => f.games >= MIN_GAMES)
    .map((f) => ({
      playerId: f.playerId,
      playerName: f.playerName,
      games: f.games,
      values: profileValues(f),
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
