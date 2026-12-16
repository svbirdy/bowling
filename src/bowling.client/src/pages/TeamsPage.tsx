import { useState } from 'react'
import { PeopleTabs } from '../components/PeopleTabs.tsx'
import { PlayerFilter } from '../components/PlayerFilter.tsx'
import { RenameForm } from '../components/RenameForm.tsx'
import { api } from '../lib/api.ts'
import { DEFAULT_RANGE } from '../lib/dateRange.ts'
import { useDataChanges } from '../lib/liveUpdates.ts'
import { playerHref, statsHref } from '../lib/router.ts'
import type { Team } from '../lib/types.ts'
import { useAsync } from '../lib/useAsync.ts'

/** Teams anlegen, umbenennen und löschen; die Spieler ordnet ihr auf der Seite Spieler zu. */
export function TeamsPage() {
  const teams = useAsync(() => api.teams.list(), [])
  // Teams und Spieler, die auf anderen Geräten angelegt oder geändert wurden, sofort zeigen
  useDataChanges((change) => {
    if (change.source === 'resync' || (change.source === 'remote' && change.entity !== 'game')) teams.reload()
  })
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)

  const run = async (action: () => Promise<unknown>) => {
    try {
      await action()
      setError(null)
      teams.reload()
      return true
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      return false
    }
  }

  const list = teams.data ?? []

  return (
    <section className="stack">
      <div className="page-header">
        <div className="row row--wrap">
          <h1>Teams</h1>
          <PeopleTabs current="teams" />
        </div>
      </div>

      <form
        className="card row row--wrap"
        onSubmit={async (e) => {
          e.preventDefault()
          if (name.trim() && (await run(() => api.teams.create(name.trim())))) setName('')
        }}
      >
        <input type="text" value={name} maxLength={100} aria-label="Name des Teams" placeholder="Name des Teams" onChange={(e) => setName(e.target.value)} />
        <button type="submit" className="button button--primary" disabled={!name.trim()}>
          Team anlegen
        </button>
      </form>

      {(error ?? teams.error?.message) && <div className="alert">{error ?? teams.error?.message}</div>}
      {teams.data?.length === 0 && <div className="empty">Noch keine Teams angelegt.</div>}

      {list.length > 0 && (
        <p className="muted small">
          Spieler ordnet ihr auf der Seite <a href="/players">Spieler</a> einem Team zu. Wie die Teams abschneiden, zeigt{' '}
          <a href={statsHref('teams', DEFAULT_RANGE)}>Statistik → Teams</a>.
        </p>
      )}

      {/* Viele Teams: Suche und zunächst nur ein Teil der Liste, wie bei den Spielerauswahlen */}
      <PlayerFilter items={list} name={(t) => t.name} label="Team suchen" storageKey="teams">
        {(visible) =>
          visible.length > 0 && (
            <ul className="card list">
              {visible.map((t) => (
                <TeamRow
                  key={t.id}
                  team={t}
                  onRename={(newName) => run(() => api.teams.update(t.id, newName))}
                  onDelete={() =>
                    confirm(
                      t.players.length > 0
                        ? `Team ${t.name} löschen? Die Spieler bleiben erhalten, sind dann aber keinem Team mehr zugeordnet.`
                        : `Team ${t.name} löschen?`,
                    ) && run(() => api.teams.remove(t.id))
                  }
                />
              ))}
            </ul>
          )
        }
      </PlayerFilter>
    </section>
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
              {team.players.length === 0 ? (
                'Keine Spieler'
              ) : (
                <>
                  {team.players.length} Spieler:{' '}
                  {team.players.map((p, i) => (
                    <span key={p.id}>
                      {i > 0 && ', '}
                      <a href={playerHref(p.id)}>{p.name}</a>
                    </span>
                  ))}
                </>
              )}
            </div>
          </div>
          <button type="button" className="button button--ghost" onClick={() => setEditing(true)}>
            Umbenennen
          </button>
          <button type="button" className="button button--danger" onClick={() => void onDelete()}>
            Löschen
          </button>
        </>
      )}
    </li>
  )
}
