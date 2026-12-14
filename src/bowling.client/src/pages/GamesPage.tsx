import { useState } from 'react'
import { api } from '../lib/api.ts'
import { formatDate } from '../lib/format.ts'
import { useAsync } from '../lib/useAsync.ts'

export function GamesPage() {
  const [playerId, setPlayerId] = useState<number | undefined>()
  const players = useAsync(() => api.players.list(), [])
  const games = useAsync(() => api.games.list(playerId), [playerId])

  return (
    <section className="stack">
      <div className="page-header">
        <h1>Spiele</h1>
        <div className="row">
          <select
            value={playerId ?? ''}
            onChange={(e) => setPlayerId(e.target.value ? Number(e.target.value) : undefined)}
            aria-label="Nach Spieler filtern"
          >
            <option value="">Alle Spieler</option>
            {players.data?.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <a className="button button--primary" href="#/games/new">
            + Neues Spiel
          </a>
        </div>
      </div>

      {games.error && <div className="alert">{games.error.message}</div>}
      {games.loading && !games.data && <p className="muted">Lade Spiele …</p>}
      {games.data?.length === 0 && (
        <div className="empty">
          Noch keine Spiele erfasst. <a href="#/games/new">Jetzt das erste Spiel anlegen</a>.
        </div>
      )}

      <div className="game-list">
        {games.data?.map((game) => {
          const complete = game.entries.filter((e) => e.isComplete)
          const best = complete.length > 1 && complete.length === game.entries.length ? Math.max(...complete.map((e) => e.score)) : null
          return (
            <a key={game.id} className="card game-card" href={`#/games/${game.id}`}>
              <div className="game-card__head">
                <strong>{formatDate(game.playedOn)}</strong>
                {game.location && <span className="muted">{game.location}</span>}
              </div>
              <ul className="game-card__entries">
                {game.entries.map((e) => (
                  <li key={e.playerId} className={best !== null && e.score === best ? 'winner' : undefined}>
                    <span>
                      {best !== null && e.score === best && <span aria-label="Sieger">🏆 </span>}
                      {e.playerName}
                    </span>
                    <span className="score">
                      {e.score}
                      {!e.isComplete && <span className="chip chip--live">läuft</span>}
                    </span>
                  </li>
                ))}
              </ul>
              {game.notes && <p className="muted small game-card__notes">{game.notes}</p>}
            </a>
          )
        })}
      </div>
    </section>
  )
}
