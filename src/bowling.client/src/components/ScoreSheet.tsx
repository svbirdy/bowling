import type { ScoreState } from '../lib/scoring.ts'

interface Props {
  name: string
  state: ScoreState
  active?: boolean
  onSelect?: () => void
  onRemove?: () => void
}

/** Klassischer Bowling-Spielzettel mit 10 Frames. */
export function ScoreSheet({ name, state, active = false, onSelect, onRemove }: Props) {
  const interactive = !!onSelect
  return (
    <div
      className={`sheet${active ? ' sheet--active' : ''}${interactive ? ' sheet--interactive' : ''}`}
      onClick={onSelect}
      role={interactive ? 'button' : undefined}
      tabIndex={interactive ? 0 : undefined}
      aria-pressed={interactive ? active : undefined}
      onKeyDown={interactive ? (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onSelect?.()) : undefined}
    >
      <div className="sheet__name">
        <span className="sheet__player">{name}</span>
        {state.isComplete ? <span className="chip chip--done">fertig</span> : active ? <span className="chip chip--live">am Zug</span> : null}
        {onRemove && (
          <button
            type="button"
            className="icon-button"
            title={`${name} aus dem Spiel entfernen`}
            onClick={(e) => {
              e.stopPropagation()
              onRemove()
            }}
          >
            ✕
          </button>
        )}
      </div>
      <div className="sheet__frames">
        {state.frames.map((frame) => (
          <div
            key={frame.number}
            className={`frame${frame.number === 10 ? ' frame--tenth' : ''}${active && !state.isComplete && frame.number === state.currentFrame ? ' frame--current' : ''}`}
          >
            <div className="frame__number">{frame.number}</div>
            <div className="frame__rolls">
              {frame.marks.map((m, i) => (
                <span key={i} className={`roll${m === 'X' ? ' roll--strike' : m === '/' ? ' roll--spare' : ''}`}>
                  {m}
                </span>
              ))}
            </div>
            <div className="frame__score">{frame.cumulative ?? ''}</div>
          </div>
        ))}
        <div className="frame frame--total">
          <div className="frame__number">Gesamt</div>
          <div className="frame__total">{state.total}</div>
        </div>
      </div>
      {state.error && <p className="sheet__error">{state.error}</p>}
    </div>
  )
}
