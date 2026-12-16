import { useRef, type InputHTMLAttributes, type KeyboardEvent } from 'react'

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'onChange' | 'className'> & {
  value: string
  onChange: (value: string) => void
  /** Bezeichnung (aria-label); der Platzhalter lautet gleich, mit „…“ */
  label: string
  /** Klasse des Rahmens (Breite im Layout) */
  className?: string
}

/**
 * Suchfeld mit eigenem Löschen-Knopf. Das Kreuz des Browsers fehlt in Firefox und auf dem iPhone und ist sonst
 * winzig; dieses ist überall gleich und auf dem Handy groß genug für den Finger. Escape leert das Feld ebenfalls,
 * Enter schließt auf dem Handy die Tastatur (außer der Aufrufer behandelt Enter selbst). Namen werden nicht
 * autokorrigiert.
 */
export function SearchInput({ value, onChange, label, className, onKeyDown, ...rest }: Props) {
  const input = useRef<HTMLInputElement>(null)

  const clear = () => {
    onChange('')
    input.current?.focus()
  }

  const keyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    onKeyDown?.(e)
    if (e.defaultPrevented) return
    if (e.key === 'Escape' && value !== '') {
      e.preventDefault()
      onChange('')
    } else if (e.key === 'Enter') {
      e.preventDefault()
      e.currentTarget.blur()
    }
  }

  return (
    <div className={['search-field', className].filter(Boolean).join(' ')}>
      <input
        ref={input}
        type="search"
        aria-label={label}
        placeholder={`${label} …`}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="none"
        spellCheck={false}
        enterKeyHint="search"
        {...rest}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={keyDown}
      />
      {value !== '' && (
        <button type="button" className="search-field__clear" aria-label="Suche löschen" title="Suche löschen" onClick={clear}>
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
            <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" fill="none" />
          </svg>
        </button>
      )}
    </div>
  )
}
