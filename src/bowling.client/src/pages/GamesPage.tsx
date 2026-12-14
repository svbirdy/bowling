import { useEffect, useMemo, useRef } from 'react'
import { api, ApiError } from '../lib/api.ts'
import { useDataChanges } from '../lib/liveUpdates.ts'
import { formatDate, formatNumber } from '../lib/format.ts'
import { groupGameDays, isRunning, type GameDay } from '../lib/gameDays.ts'
import { gamesHref, navigate } from '../lib/router.ts'
import type { Game } from '../lib/types.ts'
import { useAsync } from '../lib/useAsync.ts'
import { usePagedGames } from '../lib/usePagedGames.ts'

interface Props {
  /** Nur Spiele dieses Spielers (aus der URL, ?spieler=) */
  playerId?: number
}

/** So lange werden Meldungen über geänderte Spiele gesammelt, bevor sie geholt werden. */
const LIVE_BATCH_MS = 300

const gamesLabel = (n: number) => `${n} ${n === 1 ? 'Spiel' : 'Spiele'}`

export function GamesPage({ playerId }: Props) {
  const players = useAsync(() => api.players.list(), [])
  const games = usePagedGames(playerId)
  const days = useMemo(() => groupGameDays(games.games ?? []), [games.games])
  // Laufende Spiele kommen eigens vom Server, damit auch ältere, noch nicht nachgeladene Spiele erscheinen.
  const runningGames = useAsync(() => api.games.running(playerId), [playerId])
  const running = useMemo(() => {
    const numbers = new Map(days.flatMap((d) => d.games.map((g) => [g.game.id, g.number] as const)))
    return (runningGames.data ?? [])
      .filter(isRunning)
      .map((game) => ({ game, date: game.playedOn, number: numbers.get(game.id) }))
  }, [days, runningGames.data])
  const playerName = players.data?.find((p) => p.id === playerId)?.name

  // Live: Änderungen anderer Geräte übernehmen. Kurz hintereinander eintreffende Meldungen (ein Wurf nach dem anderen)
  // werden gesammelt; jedes geänderte Spiel wird dann einmal geholt.
  const changedGames = useRef(new Set<number>())
  const flushTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const { upsert, remove, reset } = games
  const reloadRunning = runningGames.reload
  const reloadPlayers = players.reload
  useEffect(() => () => clearTimeout(flushTimer.current), [])
  useDataChanges((change) => {
    if (change.source === 'local') return
    if (change.source === 'resync') {
      reset()
      reloadRunning()
      reloadPlayers()
      return
    }
    if (change.entity === 'player') reloadPlayers()
    if (change.entity !== 'game') return
    if (change.action === 'deleted') {
      remove(change.id)
      reloadRunning()
      return
    }
    changedGames.current.add(change.id)
    clearTimeout(flushTimer.current)
    flushTimer.current = setTimeout(() => {
      const ids = [...changedGames.current]
      changedGames.current.clear()
      reloadRunning()
      for (const id of ids) {
        api.games.get(id).then(upsert, (e: unknown) => e instanceof ApiError && e.status === 404 && remove(id))
      }
    }, LIVE_BATCH_MS)
  })

  return (
    <section className="stack">
      <div className="page-header">
        <h1>Spiele</h1>
        <div className="row">
          <select
            value={playerId ?? ''}
            onChange={(e) => navigate(gamesHref(e.target.value ? Number(e.target.value) : undefined))}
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

      {games.loading && !games.games && <p className="muted">Lade Spiele …</p>}
      {games.games?.length === 0 &&
        (playerId === undefined ? (
          <div className="empty">
            Noch keine Spiele erfasst. <a href="#/games/new">Jetzt das erste Spiel anlegen</a>.
          </div>
        ) : (
          <div className="empty">
            Keine Spiele mit {playerName ?? 'diesem Spieler'}. <a href={gamesHref()}>Alle Spiele anzeigen</a>.
          </div>
        ))}

      {running.length > 0 && (
        <div className="card running-games">
          <h2>Läuft gerade</h2>
          <ul>
            {running.map(({ game, number, date }) => (
              <li key={game.id}>
                <span>
                  <strong>
                    {formatDate(date)}
                    {number !== undefined && ` · Spiel ${number}`}
                  </strong>
                  <span className="muted small">
                    {' '}
                    {game.entries.map((e) => `${e.playerName} ${e.score}`).join(' · ')}
                  </span>
                </span>
                <a className="button button--primary" href={`#/games/${game.id}`}>
                  Weiterspielen
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}

      {days.map((day) => (
        <GameDaySection key={day.date} day={day} />
      ))}

      {games.error && (
        <div className="alert">
          {games.error.message}{' '}
          <button type="button" className="button" onClick={games.loadMore}>
            Erneut versuchen
          </button>
        </div>
      )}
      {games.hasMore && !games.error && <LoadMore loading={games.loading} onLoad={games.loadMore} />}
    </section>
  )
}

/**
 * Lädt ältere Spieltage nach, sobald das Ende der Liste in Sichtweite kommt; der Knopf bleibt als Rückfallebene
 * (z. B. ohne IntersectionObserver oder für die Tastaturbedienung).
 */
function LoadMore({ loading, onLoad }: { loading: boolean; onLoad: () => void }) {
  const sentinel = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const element = sentinel.current
    if (!element || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && onLoad(), {
      rootMargin: '400px 0px',
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [onLoad, loading])

  return (
    <div ref={sentinel} className="load-more">
      {loading ? (
        <p className="muted">Lade ältere Spiele …</p>
      ) : (
        <button type="button" className="button" onClick={onLoad}>
          Ältere Spiele laden
        </button>
      )}
    </div>
  )
}

function GameDaySection({ day }: { day: GameDay }) {
  const showLocationPerGame = day.locations.length > 1
  const summary = [
    !showLocationPerGame && day.locations[0],
    gamesLabel(day.games.length),
    day.average !== null && `Schnitt ${formatNumber(day.average)}`,
  ].filter(Boolean)

  return (
    <section className="game-day">
      <header className="game-day__head">
        <h2>{formatDate(day.date)}</h2>
        <span className="muted small">{summary.join(' · ')}</span>
        {day.winners.length > 0 && (
          <span className="game-day__winner small">
            🏆 Tagessieger {day.winners.map((w) => w.name).join(' & ')} (Ø {formatNumber(day.winners[0].average)})
          </span>
        )}
      </header>
      <div className="game-list">
        {day.games.map(({ game, number }) => (
          <GameCard key={game.id} game={game} number={number} showLocation={showLocationPerGame} />
        ))}
      </div>
    </section>
  )
}

function GameCard({ game, number, showLocation }: { game: Game; number: number; showLocation: boolean }) {
  const complete = game.entries.filter((e) => e.isComplete)
  const best = complete.length > 1 && complete.length === game.entries.length ? Math.max(...complete.map((e) => e.score)) : null

  return (
    <a className="card game-card" href={`#/games/${game.id}`}>
      <div className="game-card__head">
        <strong>Spiel {number}</strong>
        {showLocation && game.location && <span className="muted">{game.location}</span>}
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
}
