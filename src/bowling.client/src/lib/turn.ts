import type { ScoreState } from './scoring.ts'

/**
 * Ein Spieler für die Frage, wer am Zug ist. `framesBehind`: mitten im Spiel dazugekommen und reihum mitgespielt, um so
 * viele Frames liegt er hinter den anderen (die fehlenden wirft er am Ende). Ohne Angabe oder 0: Er holt fehlende Frames
 * sofort nach.
 */
export interface TurnPlayer {
  playerId: number
  state: ScoreState
  framesBehind?: number
}

const completedFrames = (state: ScoreState) => state.frames.filter((f) => f.isComplete).length
const midFrame = (state: ScoreState) => state.frames.some((f) => !f.isComplete && f.rolls.length > 0)
/** Fertige Frames, gezählt ab dem ersten Frame der anderen: in welcher Runde der Spieler ist */
const round = (p: TurnPlayer) => completedFrames(p.state) + (p.framesBehind ?? 0)

/**
 * Wer am Zug ist, allein aus den gespeicherten Würfen bestimmt (damit jedes Gerät und jedes Neuladen dasselbe zeigt):
 * der noch nicht fertige Spieler, der in der frühesten Runde ist. Bei Gleichstand der, dessen Frame schon begonnen ist,
 * sonst der in der Reihenfolge erste. Ohne offene Spieler null.
 *
 * Wer ohne Versatz dazukommt, ist so lange dran, bis er so viele Frames hat wie die anderen. Wer mit Versatz reihum
 * mitspielt, wirft je Runde einen Frame (als Letzter, weil er hinten steht) und den Rest, wenn die anderen fertig sind.
 */
export function nextUp(players: readonly TurnPlayer[]): number | null {
  let best: { playerId: number; round: number; started: boolean } | null = null
  for (const p of players) {
    if (p.state.isComplete || p.state.error) continue
    const r = round(p)
    const started = midFrame(p.state)
    if (!best || r < best.round || (r === best.round && started && !best.started)) best = { playerId: p.playerId, round: r, started }
  }
  return best?.playerId ?? null
}

/**
 * Um wie viele Frames ein Spieler zurückliegt, der jetzt dazukommt und reihum mitspielt: so viele Runden sind
 * gespielt. Läuft eine Runde noch (einige haben ihren Frame schon geworfen), spielt er in dieser Runde als Letzter mit.
 * 0, solange noch niemand einen Frame fertig hat.
 */
export function framesBehindOnJoin(players: readonly TurnPlayer[]): number {
  if (players.length === 0) return 0
  const rounds = players.map((p) => Math.min(round(p), 10))
  const last = Math.max(...rounds)
  const current = rounds.includes(last - 1) ? last - 1 : last
  return Math.min(current, 9)
}
