import { useState } from 'react'

/** Umbenennen an Ort und Stelle (Spieler, Teams): Feld mit dem bisherigen Namen, Speichern und Abbrechen. */
export function RenameForm({ initial, onSave, onCancel }: { initial: string; onSave: (name: string) => Promise<boolean>; onCancel: () => void }) {
  const [name, setName] = useState(initial)
  return (
    <form
      className="row grow"
      onSubmit={async (e) => {
        e.preventDefault()
        if (await onSave(name.trim())) onCancel()
      }}
    >
      {/* Das Formular erscheint erst auf Klick auf „Umbenennen“: Der Fokus gehört dann ins Feld. */}
      {/* oxlint-disable-next-line jsx-a11y/no-autofocus */}
      <input type="text" value={name} maxLength={100} aria-label="Neuer Name" autoFocus onChange={(e) => setName(e.target.value)} />
      <button type="submit" className="button button--primary" disabled={!name.trim()}>
        Speichern
      </button>
      <button type="button" className="button button--ghost" onClick={onCancel}>
        Abbrechen
      </button>
    </form>
  )
}
