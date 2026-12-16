import { useId, useState, type ReactNode } from 'react'
import { SEARCH_FROM, SHOWN, visibleItems } from '../lib/playerSearch.ts'
import { useSessionState } from '../lib/useSessionState.ts'

interface Props<T> {
  /** alle Einträge, die wichtigsten zuerst (die gekürzte Liste zeigt die ersten) */
  items: readonly T[]
  name: (item: T) => string
  isSelected?: (item: T) => boolean
  /** Bezeichnung des Suchfelds */
  label?: string
  /** Enter im Suchfeld übernimmt den ersten passenden, noch nicht ausgewählten Eintrag; danach leert sich das Feld. */
  onPick?: (item: T) => void
  /** Wie viele nicht ausgewählte Einträge die gekürzte Liste zeigt */
  limit?: number
  /**
   * Die sichtbaren Einträge darstellen (z. B. als Schalter). Mit barInside platziert der Aufrufer die Suchleiste selbst
   * (zweites Argument; ohne Suche null), etwa in einer Tabellenkarte unter der Überschrift.
   */
  children: (visible: T[], bar: ReactNode) => ReactNode
  barInside?: boolean
  /** Suche und „Alle anzeigen“ für die Dauer des Tabs unter diesem Namen merken (Seite verlassen und zurückkehren) */
  storageKey?: string
}

const none = () => false

/**
 * Spielerauswahl, die auch mit Hunderten Spielern übersichtlich bleibt: Bei wenigen Einträgen erscheinen alle; ab
 * SEARCH_FROM ein Suchfeld und nur die ausgewählten sowie die ersten übrigen Einträge, der Rest über „Alle anzeigen“.
 */
export function PlayerFilter<T>({ items, name, isSelected = none, label = 'Spieler suchen', onPick, limit = SHOWN, children, barInside = false, storageKey }: Props<T>) {
  const local = useState('')
  const localShowAll = useState(false)
  const stored = useSessionState(`${storageKey}.suche`, '')
  const storedShowAll = useSessionState(`${storageKey}.alle`, false)
  const [query, setQuery] = storageKey ? stored : local
  const [showAll, setShowAll] = storageKey ? storedShowAll : localShowAll
  const statusId = useId()

  if (items.length < SEARCH_FROM) return <>{children([...items], null)}</>

  const visible = visibleItems(items, name, isSelected, query, showAll, limit)
  const searching = query.trim() !== ''
  const status = searching
    ? visible.matches === 0
      ? 'Keine Treffer'
      : `${visible.matches} Treffer${visible.hidden > 0 ? `, ${visible.matches - visible.hidden} angezeigt` : ''}`
    : visible.hidden > 0
      ? `${items.length - visible.hidden} von ${items.length} angezeigt`
      : `alle ${items.length} angezeigt`

  const bar = (
    <div className="player-filter__bar">
      <input
        type="search"
        className="player-filter__search"
        value={query}
        aria-label={label}
        aria-describedby={statusId}
        placeholder={`${label} …`}
        enterKeyHint={onPick ? 'done' : 'search'}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && onPick) {
            e.preventDefault()
            if (searching && visible.first !== undefined) {
              onPick(visible.first)
              setQuery('')
            }
          }
        }}
      />
      <span id={statusId} className="muted small" aria-live="polite">
        {status}
      </span>
      {(visible.hidden > 0 || showAll) && (
        <button type="button" className="button button--small" aria-expanded={showAll} onClick={() => setShowAll(!showAll)}>
          {showAll ? 'Weniger anzeigen' : searching ? `Alle ${visible.matches} Treffer anzeigen` : `Alle ${items.length} anzeigen`}
        </button>
      )}
    </div>
  )

  if (barInside) return <>{children(visible.items, bar)}</>
  return (
    <div className="player-filter">
      {bar}
      {children(visible.items, bar)}
    </div>
  )
}
