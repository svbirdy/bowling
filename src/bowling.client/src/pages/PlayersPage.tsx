import { useState } from 'react'
import { api } from '../lib/api.ts'
import { useDataChanges } from '../lib/liveUpdates.ts'
import { playerHref } from '../lib/router.ts'
import type { Player, Team } from '../lib/types.ts'
import { useAsync } from '../lib/useAsync.ts'

export function PlayersPage() {
  const players = useAsync(() => api.players.list(), [])
  const teams = useAsync(() => api.teams.list(), [])
  // Spieler und Teams, die auf anderen Geräten angelegt oder geändert wurden, sofort zeigen
  useDataChanges((change) => {
    if (change.source === 'resync' || (change.source === 'remote' && change.entity !== 'game')) {
      players.reload()
      teams.reload()
    }
  })
  const [name, setName] = useState('')
  const [teamId, setTeamId] = useState<number | null>(null)
  const [teamName, setTeamName] = useState('')
  const [error, setError] = useState<string | null>(null)

  const run = async (action: () => Promise<unknown>) => {
    try {
      await action()
      setError(null)
      players.reload()
      teams.reload()
      return true
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      return false
    }
  }

  const loadError = players.error?.message ?? teams.error?.message
  const teamList = teams.data ?? []

  return (
    <section className="stack">
      <div className="page-header">
        <h1>Spieler</h1>
      </div>

      <form
        className="card row row--wrap"
        onSubmit={async (e) => {
          e.preventDefault()
          if (name.trim() && (await run(() => api.players.create(name.trim(), teamId)))) setName('')
        }}
      >
        <input type="text" value={name} maxLength={100} aria-label="Name des Spielers" placeholder="Name des Spielers" onChange={(e) => setName(e.target.value)} />
        <TeamSelect teams={teamList} value={teamId} onChange={setTeamId} />
        <button type="submit" className="button button--primary" disabled={!name.trim()}>
          Spieler anlegen
        </button>
      </form>

      {(error ?? loadError) && <div className="alert">{error ?? loadError}</div>}
      {players.data?.length === 0 && <div className="empty">Noch keine Spieler angelegt.</div>}

      <ul className="card list">
        {players.data?.map((p) => (
          <PlayerRow
            key={p.id}
            player={p}
            teams={teamList}
            onRename={(newName) => run(() => api.players.update(p.id, newName, p.teamId))}
            onTeamChange={(newTeamId) => run(() => api.players.update(p.id, p.name, newTeamId))}
            onDelete={() => confirm(`${p.name} löschen?`) && run(() => api.players.remove(p.id))}
          />
        ))}
      </ul>

      <div className="page-header">
        <h2>Teams</h2>
      </div>

      <form
        className="card row"
        onSubmit={async (e) => {
          e.preventDefault()
          if (teamName.trim() && (await run(() => api.teams.create(teamName.trim())))) setTeamName('')
        }}
      >
        <input type="text" value={teamName} maxLength={100} aria-label="Name des Teams" placeholder="Name des Teams" onChange={(e) => setTeamName(e.target.value)} />
        <button type="submit" className="button button--primary" disabled={!teamName.trim()}>
          Team anlegen
        </button>
      </form>

      {teams.data?.length === 0 && <div className="empty">Noch keine Teams angelegt.</div>}

      <ul className="card list">
        {teamList.map((t) => (
          <TeamRow
            key={t.id}
            team={t}
            onRename={(newName) => run(() => api.teams.update(t.id, newName))}
            onDelete={() => {
              if (teamId === t.id) setTeamId(null)
              return (
                confirm(t.players.length > 0 ? `Team ${t.name} löschen? Die Spieler bleiben erhalten, sind dann aber keinem Team mehr zugeordnet.` : `Team ${t.name} löschen?`) &&
                run(() => api.teams.remove(t.id))
              )
            }}
          />
        ))}
      </ul>
    </section>
  )
}

function TeamSelect({ teams, value, onChange }: { teams: Team[]; value: number | null; onChange: (teamId: number | null) => void }) {
  return (
    <select aria-label="Team" value={value ?? ''} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}>
      <option value="">Kein Team</option>
      {teams.map((t) => (
        <option key={t.id} value={t.id}>
          {t.name}
        </option>
      ))}
    </select>
  )
}

function RenameForm({ initial, onSave, onCancel }: { initial: string; onSave: (name: string) => Promise<boolean>; onCancel: () => void }) {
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

function PlayerRow({
  player,
  teams,
  onRename,
  onTeamChange,
  onDelete,
}: {
  player: Player
  teams: Team[]
  onRename: (name: string) => Promise<boolean>
  onTeamChange: (teamId: number | null) => Promise<boolean>
  onDelete: () => void
}) {
  const [editing, setEditing] = useState(false)

  return (
    <li className="list__item">
      {editing ? (
        <RenameForm initial={player.name} onSave={onRename} onCancel={() => setEditing(false)} />
      ) : (
        <>
          <div className="grow">
            <a className="player-link" href={playerHref(player.id)}>
              <strong>{player.name}</strong>
            </a>
            <div className="muted small">
              {player.gamesPlayed === 1 ? '1 Spiel' : `${player.gamesPlayed} Spiele`}
              {player.teamName && ` · Team ${player.teamName}`}
            </div>
          </div>
          <TeamSelect teams={teams} value={player.teamId} onChange={(id) => void onTeamChange(id)} />
          <a className="button button--ghost" href={playerHref(player.id)}>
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

function TeamRow({ team, onRename, onDelete }: { team: Team; onRename: (name: string) => Promise<boolean>; onDelete: () => void }) {
  const [editing, setEditing] = useState(false)

  return (
    <li className="list__item">
      {editing ? (
        <RenameForm initial={team.name} onSave={onRename} onCancel={() => setEditing(false)} />
      ) : (
        <>
          <div className="grow">
            <strong>{team.name}</strong>
            <div className="muted small">
              {team.players.length === 0 ? 'Keine Spieler' : team.players.map((p) => p.name).join(', ')}
            </div>
          </div>
          <button type="button" className="button button--ghost" onClick={() => setEditing(true)}>
            Umbenennen
          </button>
          <button type="button" className="button button--danger" onClick={onDelete}>
            Löschen
          </button>
        </>
      )}
    </li>
  )
}
