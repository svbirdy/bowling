import type { PlayerFrameStats } from './types.ts'

/** Fasst die Frame-Statistiken mehrerer Spieler zu einer Gesamtauswertung zusammen. */
export function combineFrameStats(all: PlayerFrameStats[]): PlayerFrameStats {
  return {
    playerId: 0,
    playerName: 'Alle Spieler',
    games: all.reduce((sum, s) => sum + s.games, 0),
    frames: Array.from({ length: 10 }, (_, i) => ({
      number: i + 1,
      scoreSum: all.reduce((sum, s) => sum + s.frames[i].scoreSum, 0),
      strikes: all.reduce((sum, s) => sum + s.frames[i].strikes, 0),
      spares: all.reduce((sum, s) => sum + s.frames[i].spares, 0),
      open: all.reduce((sum, s) => sum + s.frames[i].open, 0),
    })),
    firstBallCounts: Array.from({ length: 11 }, (_, pins) => all.reduce((sum, s) => sum + s.firstBallCounts[pins], 0)),
    strikes: all.reduce((sum, s) => sum + s.strikes, 0),
    strikeChances: all.reduce((sum, s) => sum + s.strikeChances, 0),
    spares: all.reduce((sum, s) => sum + s.spares, 0),
    spareChances: all.reduce((sum, s) => sum + s.spareChances, 0),
  }
}

export interface FrameSummary {
  /** Strikes je Strike-Chance inkl. Bonuswürfe im 10. Frame (0–1), wie in den offiziellen Statistiken */
  strikeRate: number
  /** Spares je Spare-Chance (Wurf auf Restpins) inkl. 10. Frame (0–1) */
  spareConversion: number
  /** Anteil offener Frames (0–1) */
  openRate: number
  /** Durchschnittlich umgeworfene Pins im ersten Wurf */
  firstBallAverage: number
  /** Punkte je Frame 1–10 im Schnitt */
  averagePerFrame: number[]
  /** Anteil (0–1) je Frame 1–10 */
  strikeShare: number[]
  spareShare: number[]
  openShare: number[]
  /** Anteil (0–1) des ersten Wurfs je Pin-Zahl 0–10 */
  firstBallShare: number[]
}

const ratio = (part: number, total: number) => (total > 0 ? part / total : 0)

export function summarizeFrames(s: PlayerFrameStats): FrameSummary {
  const strikes = s.frames.reduce((sum, f) => sum + f.strikes, 0)
  const spares = s.frames.reduce((sum, f) => sum + f.spares, 0)
  const open = s.frames.reduce((sum, f) => sum + f.open, 0)
  const frames = strikes + spares + open
  const firstBalls = s.firstBallCounts.reduce((a, b) => a + b, 0)

  return {
    strikeRate: ratio(s.strikes, s.strikeChances),
    spareConversion: ratio(s.spares, s.spareChances),
    openRate: ratio(open, frames),
    firstBallAverage: ratio(
      s.firstBallCounts.reduce((sum, count, pins) => sum + count * pins, 0),
      firstBalls,
    ),
    averagePerFrame: s.frames.map((f) => ratio(f.scoreSum, s.games)),
    strikeShare: s.frames.map((f) => ratio(f.strikes, f.strikes + f.spares + f.open)),
    spareShare: s.frames.map((f) => ratio(f.spares, f.strikes + f.spares + f.open)),
    openShare: s.frames.map((f) => ratio(f.open, f.strikes + f.spares + f.open)),
    firstBallShare: s.firstBallCounts.map((c) => ratio(c, firstBalls)),
  }
}
