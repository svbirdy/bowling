import { useMemo, useState } from 'react'
import { PlayerFilter } from '../components/PlayerFilter.tsx'
import { activeSince, isActive } from '../lib/activePlayers.ts'
import { api } from '../lib/api.ts'
import { formatDate } from '../lib/format.ts'
import { matchesName } from '../lib/playerSearch.ts'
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

      {!!players.data?.length && (
        <PlayerList
          players={players.data}
          teams={teamList}
          onRename={(p, newName) => run(() => api.players.update(p.id, newName, p.teamId))}
          onTeamChange={(p, newTeamId) => run(() => api.players.update(p.id, p.name, newTeamId))}
          onDelete={(p) => confirm(`${p.name} löschen?`) && run(() => api.players.remove(p.id))}
        />
      )}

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

      {/* Viele Teams: Suche und zunächst nur ein Teil der Liste, wie bei den Spielerauswahlen */}
      <PlayerFilter items={teamList} name={(t) => t.name} label="Team suchen">
        {(visible) =>
          visible.length > 0 && (
            <ul className="card list">
              {visible.map((t) => (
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
          )
        }
      </PlayerFilter>
    </section>
  )
}

/** So viele Spieler zeigt die Liste auf einmal; weitere mit „Mehr anzeigen“. */
const PAGE_SIZE = 50

/** Teamfilter: alle, ohne Team oder eine Team-ID */
type TeamFilter = 'all' | 'none' | number

/** Aktivität: alle, in den letzten 12 Monaten gespielt oder länger nicht */
type ActivityFilter = 'all' | 'active' | 'inactive'

type PlayerSort = 'name' | 'recent' | 'games'

const SORTS: Record<PlayerSort, { label: string; compare: (a: Player, b: Player) => number }> = {
  name: { label: 'Name', compare: (a, b) => a.name.localeCompare(b.name, 'de') },
  // Wer nie gespielt hat, steht am Ende.
  recent: { label: 'Zuletzt gespielt', compare: (a, b) => (b.lastPlayedOn ?? '').localeCompare(a.lastPlayedOn ?? '') || a.name.localeCompare(b.name, 'de') },
  games: { label: 'Meiste Spiele', compare: (a, b) => b.gamesPlayed - a.gamesPlayed || a.name.localeCompare(b.name, 'de') },
}

interface PlayerListProps {
  players: Player[]
  teams: Team[]
  onRename: (player: Player, name: string) => Promise<boolean>
  onTeamChange: (player: Player, teamId: number | null) => Promise<boolean>
  onDelete: (player: Player) => void
}

/** Spielerliste mit Suche, Teamfilter und Sortierung; lange Listen erscheinen in Stücken. */
function PlayerList({ players, teams, onRename, onTeamChange, onDelete }: PlayerListProps) {
  const [query, setQuery] = useState('')
  const [team, setTeam] = useState<TeamFilter>('all')
  const [activity, setActivity] = useState<ActivityFilter>('all')
  const [sort, setSort] = useState<PlayerSort>('name')
  const since = activeSince()
  // Den Aktivitätsfilter gibt es erst, wenn manche Spieler länger nicht gespielt haben (über die Jahre Ausgeschiedene).
  const hasInactive = useMemo(() => players.some((p) => !isActive(p, since)), [players, since])
  const [limit, setLimit] = useState(PAGE_SIZE)

  const filtered = useMemo(
    () =>
      players
        .filter((p) => (team === 'all' ? true : team === 'none' ? p.teamId === null : p.teamId === team))
        .filter((p) => activity === 'all' || isActive(p, since) === (activity === 'active'))
        .filter((p) => matchesName(p.name, query))
        .sort(SORTS[sort].compare),
    [players, team, activity, since, query, sort],
  )
  const shown = filtered.slice(0, limit)
  const filtering = query.trim() !== '' || team !== 'all' || activity !== 'all'
  // Neue Suche oder neuer Filter: wieder mit der ersten Seite anfangen.
  const reset = () => setLimit(PAGE_SIZE)

  return (
    <>
      {players.length > 1 && (
        <div className="list-toolbar" role="search" aria-label="Spieler filtern">
          <input
            type="search"
            value={query}
            aria-label="Spieler suchen"
            placeholder="Spieler suchen …"
            onChange={(e) => {
              setQuery(e.target.value)
              reset()
            }}
          />
          <select
            aria-label="Nach Team filtern"
            value={String(team)}
            onChange={(e) => {
              const v = e.target.value
              setTeam(v === 'all' || v === 'none' ? v : Number(v))
              reset()
            }}
          >
            <option value="all">Alle Teams</option>
            <option value="none">Ohne Team</option>
            {teams.map((t) => (
              <option key={t.id} value={t.id}>
                Team {t.name}
              </option>
            ))}
          </select>
          {hasInactive && (
            <select
              aria-label="Nach Aktivität filtern"
              value={activity}
              onChange={(e) => {
                setActivity(e.target.value as ActivityFilter)
                reset()
              }}
            >
              <option value="all">Aktive und ehemalige</option>
              <option value="active">Aktiv (letzte 12 Monate)</option>
              <option value="inactive">Länger nicht gespielt</option>
            </select>
          )}
          <select aria-label="Sortieren nach" value={sort} onChange={(e) => setSort(e.target.value as PlayerSort)}>
            {(Object.keys(SORTS) as PlayerSort[]).map((key) => (
              <option key={key} value={key}>
                Sortiert nach {SORTS[key].label}
              </option>
            ))}
          </select>
          <span className="muted small" aria-live="polite">
            {filtering ? `${filtered.length} von ${players.length} Spielern` : `${players.length} Spieler`}
            {shown.length < filtered.length && ` · ${shown.length} angezeigt`}
          </span>
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="empty">Kein Spieler passt zu Suche und Filter.</div>
      ) : (
        <ul className="card list">
          {shown.map((p) => (
            <PlayerRow
              key={p.id}
              player={p}
              teams={teams}
              onRename={(newName) => onRename(p, newName)}
              onTeamChange={(newTeamId) => onTeamChange(p, newTeamId)}
              onDelete={() => onDelete(p)}
            />
          ))}
        </ul>
      )}

      {shown.length < filtered.length && (
        <div className="row row--center">
          <button type="button" className="button" onClick={() => setLimit(limit + PAGE_SIZE)}>
            Weitere {Math.min(PAGE_SIZE, filtered.length - shown.length)} von {filtered.length - shown.length} anzeigen
          </button>
        </div>
      )}
    </>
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
              {player.lastPlayedOn && ` · zuletzt ${formatDate(player.lastPlayedOn)}`}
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
              {team.players.length === 0
                ? 'Keine Spieler'
                : `${team.players.length} Spieler: ${team.players.map((p) => p.name).join(', ')}`}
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
