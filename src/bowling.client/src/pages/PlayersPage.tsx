import { useState } from 'react'
import { api } from '../lib/api.ts'
import type { Player } from '../lib/types.ts'
import { useAsync } from '../lib/useAsync.ts'

export function PlayersPage() {
  const players = useAsync(() => api.players.list(), [])
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)

  const run = async (action: () => Promise<unknown>) => {
    try {
      await action()
      setError(null)
      players.reload()
      return true
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      return false
    }
  }

  return (
    <section className="stack">
      <div className="page-header">
        <h1>Spieler</h1>
      </div>

      <form
        className="card row"
        onSubmit={async (e) => {
          e.preventDefault()
          if (name.trim() && (await run(() => api.players.create(name.trim())))) setName('')
        }}
      >
        <input type="text" value={name} maxLength={100} placeholder="Name des Spielers" onChange={(e) => setName(e.target.value)} />
        <button type="submit" className="button button--primary" disabled={!name.trim()}>
          Spieler anlegen
        </button>
      </form>

      {(error ?? players.error?.message) && <div className="alert">{error ?? players.error?.message}</div>}
      {players.data?.length === 0 && <div className="empty">Noch keine Spieler angelegt.</div>}

      <ul className="card list">
        {players.data?.map((p) => (
          <PlayerRow
            key={p.id}
            player={p}
            onRename={(newName) => run(() => api.players.update(p.id, newName))}
            onDelete={() => confirm(`${p.name} löschen?`) && run(() => api.players.remove(p.id))}
          />
        ))}
      </ul>
    </section>
  )
}

function PlayerRow({ player, onRename, onDelete }: { player: Player; onRename: (name: string) => Promise<boolean>; onDelete: () => void }) {
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(player.name)

  return (
    <li className="list__item">
      {editing ? (
        <form
          className="row grow"
          onSubmit={async (e) => {
            e.preventDefault()
            if (await onRename(name.trim())) setEditing(false)
          }}
        >
          <input type="text" value={name} maxLength={100} autoFocus onChange={(e) => setName(e.target.value)} />
          <button type="submit" className="button button--primary" disabled={!name.trim()}>
            Speichern
          </button>
          <button
            type="button"
            className="button button--ghost"
            onClick={() => {
              setName(player.name)
              setEditing(false)
            }}
          >
            Abbrechen
          </button>
        </form>
      ) : (
        <>
          <div className="grow">
            <strong>{player.name}</strong>
            <div className="muted small">{player.gamesPlayed === 1 ? '1 Spiel' : `${player.gamesPlayed} Spiele`}</div>
          </div>
          <a className="button button--ghost" href="#/stats">
            Statistik
          </a>
          <button type="button" className="button button--ghost" onClick={() => setEditing(true)}>
            Umbenennen
          </button>
          <button
            type="button"
            className="button button--danger"
            onClick={onDelete}
            disabled={player.gamesPlayed > 0}
            title={player.gamesPlayed > 0 ? 'Spieler mit Spielen können nicht gelöscht werden' : undefined}
          >
            Löschen
          </button>
        </>
      )}
    </li>
  )
}
