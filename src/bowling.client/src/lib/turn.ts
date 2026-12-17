import type { ScoreState } from './scoring.ts'

const completedFrames = (state: ScoreState) => state.frames.filter((f) => f.isComplete).length
const midFrame = (state: ScoreState) => state.frames.some((f) => !f.isComplete && f.rolls.length > 0)

/**
 * Wer am Zug ist, allein aus den Würfen bestimmt (damit jedes Gerät und jedes Neuladen dasselbe zeigt): der noch nicht
 * fertige Spieler mit den wenigsten fertigen Frames. Bei Gleichstand der, dessen Frame schon begonnen ist, sonst der
 * in der Reihenfolge erste. Ohne offene Spieler null.
 */
export function nextUp(players: readonly { playerId: number; state: ScoreState }[]): number | null {
  let best: { playerId: number; frames: number; started: boolean } | null = null
  for (const { playerId, state } of players) {
    if (state.isComplete || state.error) continue
    const frames = completedFrames(state)
    const started = midFrame(state)
    if (!best || frames < best.frames || (frames === best.frames && started && !best.started)) best = { playerId, frames, started }
  }
  return best?.playerId ?? null
}
