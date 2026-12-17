import { MILESTONE_ICONS } from '../lib/milestones.ts'
import type { ScoreState } from '../lib/scoring.ts'
import type { MilestoneDefinition, MilestoneEvent } from '../lib/types.ts'
import { useScrollable } from '../lib/useScrollable.ts'

interface Props {
  name: string
  state: ScoreState
  active?: boolean
  /** Kurzer Hinweis neben dem Namen (z. B. dass der Spieler später dazugekommen ist), mit Erklärung im Tooltip */
  note?: { text: string; title: string }
  onSelect?: () => void
  onRemove?: () => void
  /** In diesem Spiel erreichte Meilensteine und Bestleistungen */
  highlights?: MilestoneEvent[]
  /** Definitionen der Meilensteine, für die Bedingung im Tooltip */
  definitions?: MilestoneDefinition[]
}

/** Klassischer Bowling-Spielzettel mit 10 Frames. */
export function ScoreSheet({ name, state, active = false, note, onSelect, onRemove, highlights = [], definitions = [] }: Props) {
  const interactive = !!onSelect
  // Auf schmalen Bildschirmen scrollt der Zettel seitlich. Ohne Schaltflächen darin (schreibgeschützt) wird er dann
  // selbst fokussierbar, damit er sich per Tastatur scrollen lässt.
  const [ref, scrolls] = useScrollable<HTMLDivElement>(state)
  const describe = (h: MilestoneEvent) => {
    const condition = definitions.find((d) => d.key === h.key)?.description
    return condition ? `${condition} – ${h.detail}` : h.detail
  }
  return (
    // Mit der Maus wählt ein Klick irgendwo auf den Zettel den Spieler. Für Tastatur und Screenreader ist der Name die
    // Schaltfläche (der ganze Zettel kann keine sein, weil er die Entfernen-Schaltfläche enthält); ihr Klick
    // erreicht ebenfalls den Handler des Zettels.
    // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
    <div
      ref={ref}
      className={`sheet${active ? ' sheet--active' : ''}${interactive ? ' sheet--interactive' : ''}`}
      onClick={onSelect}
      {...(!interactive && scrolls && { tabIndex: 0, role: 'region', 'aria-label': `Spielzettel von ${name}` })}
    >
      <div className="sheet__name">
        {interactive ? (
          <button type="button" className="sheet__player sheet__select" aria-pressed={active}>
            {name}
          </button>
        ) : (
          <span className="sheet__player">{name}</span>
        )}
        {note && (
          <span className="sheet__note" title={note.title}>
            {note.text}
          </span>
        )}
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
      {highlights.length > 0 && (
        <ul className="sheet__highlights" aria-label={`Meilensteine von ${name} in diesem Spiel`}>
          {highlights.map((h) => (
            <li key={h.key} className="highlight" title={describe(h)}>
              <span className="badge" aria-hidden="true">
                {MILESTONE_ICONS[h.key]}
              </span>
              {h.title}
            </li>
          ))}
        </ul>
      )}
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
