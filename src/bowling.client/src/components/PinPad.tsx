import { PINS, type ScoreState } from '../lib/scoring.ts'

interface Props {
  state: ScoreState
  playerName: string
  onRoll: (pins: number) => void
  onUndo: () => void
  canUndo: boolean
  /** Spielername, wenn Rückgängig einen Wurf eines anderen Spielers zurücknimmt */
  undoLabel?: string
}

/** Eingabefeld für die umgeworfenen Pins des nächsten Wurfs. */
export function PinPad({ state, playerName, onRoll, onUndo, canUndo, undoLabel }: Props) {
  const max = state.nextRollMax
  const done = max === null

  return (
    <div className="pinpad" aria-label="Pins eingeben">
      <div className="pinpad__header">
        <strong>{playerName}</strong>
        <span className="muted">
          {done ? (state.error ? 'Ungültige Eingabe' : 'Spiel beendet') : `Frame ${state.currentFrame} · max. ${max} Pins`}
        </span>
      </div>
      <div className="pinpad__grid">
        {Array.from({ length: PINS }, (_, pins) => (
          <button
            key={pins}
            type="button"
            className="pin-button"
            disabled={done || pins > max!}
            onClick={() => onRoll(pins)}
            title={!done && pins === max && !state.nextRollFresh ? 'Spare' : undefined}
          >
            {pins === 0 ? '–' : pins}
          </button>
        ))}
        <button
          type="button"
          className="pin-button pin-button--special"
          disabled={done || !state.nextRollFresh}
          onClick={() => onRoll(PINS)}
          title="Strike (Taste X)"
        >
          X
        </button>
        <button
          type="button"
          className="pin-button pin-button--special"
          disabled={done || state.nextRollFresh}
          onClick={() => onRoll(max!)}
          title="Spare (Taste /)"
        >
          /
        </button>
      </div>
      <div className="pinpad__actions">
        <button type="button" className="button button--ghost" onClick={onUndo} disabled={!canUndo}>
          ↶ Rückgängig{undoLabel ? ` (${undoLabel})` : ''}
        </button>
        <span className="muted small">Tastatur: 0–9, X, /, -, Rücktaste · Strg+S speichert</span>
      </div>
    </div>
  )
}
