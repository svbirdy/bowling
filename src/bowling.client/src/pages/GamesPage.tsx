import { useEffect, useMemo, useRef, useState } from 'react'
import { splitByActivity } from '../lib/activePlayers.ts'
import { api, ApiError } from '../lib/api.ts'
import { useDataChanges } from '../lib/liveUpdates.ts'
import { formatDate, formatNumber } from '../lib/format.ts'
import { groupGameDays, isRunning, type GameDay } from '../lib/gameDays.ts'
import {
  changesMonths,
  formatMonthName,
  formatPeriod,
  groupByYear,
  periodEnd,
  periodMonth,
  periodYear,
  type GameYear,
  type Period,
} from '../lib/gameMonths.ts'
import { gamesHref, navigate } from '../lib/router.ts'
import type { Game, Player } from '../lib/types.ts'
import { useAsync } from '../lib/useAsync.ts'
import { usePagedGames } from '../lib/usePagedGames.ts'

interface Props {
  /** Nur Spiele dieses Spielers (aus der URL, ?spieler=) */
  playerId?: number
  /** Die Liste beginnt mit diesem Jahr oder Monat (YYYY bzw. YYYY-MM, aus der URL, ?ab=) statt mit den neuesten Spielen */
  period?: Period
}

/** So lange werden Meldungen über geänderte Spiele gesammelt, bevor sie geholt werden. */
const LIVE_BATCH_MS = 300

/** So viele laufende Spiele zeigt die Liste, bis man alle anfordert (an Vereinsabenden laufen viele Bahnen zugleich). */
const MAX_RUNNING_SHOWN = 5

const gamesLabel = (n: number) => `${n} ${n === 1 ? 'Spiel' : 'Spiele'}`
const daysLabel = (n: number) => `${n} ${n === 1 ? 'Abend' : 'Abende'}`

export function GamesPage({ playerId, period }: Props) {
  const players = useAsync(() => api.players.list(), [])
  const games = usePagedGames(playerId, period ? periodEnd(period) : null)
  const months = useAsync(() => api.games.months(playerId), [playerId])
  const years = useMemo(() => (months.data ? groupByYear(months.data) : undefined), [months.data])
  const days = useMemo(() => groupGameDays(games.games ?? []), [games.games])
  // Laufende Spiele kommen eigens vom Server, samt Nummer am Spieltag, damit auch ältere, noch nicht nachgeladene
  // Spiele vollständig erscheinen.
  const runningGames = useAsync(() => api.games.running(playerId), [playerId])
  const running = useMemo(() => (runningGames.data ?? []).filter((r) => isRunning(r.game)), [runningGames.data])
  const playerName = players.data?.find((p) => p.id === playerId)?.name
  const [showAllRunning, setShowAllRunning] = useState(false)

  // Live: Änderungen anderer Geräte übernehmen. Kurz hintereinander eintreffende Meldungen (ein Wurf nach dem anderen)
  // werden gesammelt; jedes geänderte Spiel wird dann einmal geholt.
  const changedGames = useRef(new Set<number>())
  const flushTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const { upsert, remove, reset } = games
  const reloadRunning = runningGames.reload
  const reloadPlayers = players.reload
  const reloadMonths = months.reload
  // Zuletzt bekannter Stand je Spiel: daran lässt sich erkennen, ob eine Änderung die Monatsübersicht betrifft.
  const knownGames = useRef(new Map<number, Game>())
  useEffect(() => {
    knownGames.current = new Map(
      [...(runningGames.data ?? []).map((r) => r.game), ...(games.games ?? [])].map((g) => [g.id, g]),
    )
  }, [games.games, runningGames.data])
  useEffect(() => () => clearTimeout(flushTimer.current), [])
  useDataChanges((change) => {
    if (change.source === 'local') return
    if (change.source === 'resync') {
      reset()
      reloadRunning()
      reloadPlayers()
      reloadMonths()
      return
    }
    if (change.entity === 'player') reloadPlayers()
    if (change.entity !== 'game') return
    if (change.action === 'deleted') {
      remove(change.id)
      reloadRunning()
      reloadMonths()
      return
    }
    changedGames.current.add(change.id)
    clearTimeout(flushTimer.current)
    flushTimer.current = setTimeout(() => {
      const ids = [...changedGames.current]
      changedGames.current.clear()
      // Stand vor dem Neuladen festhalten, sonst vergleicht ein schnelleres Neuladen der laufenden Spiele neu mit neu.
      const before = new Map(ids.map((id) => [id, knownGames.current.get(id)]))
      reloadRunning()
      for (const id of ids) {
        api.games.get(id).then(
          (game) => {
            if (changesMonths(before.get(id), game)) reloadMonths()
            upsert(game)
          },
          (e: unknown) => {
            if (!(e instanceof ApiError && e.status === 404)) return
            remove(id)
            reloadMonths()
          },
        )
      }
    }, LIVE_BATCH_MS)
  })

  return (
    <section className="stack">
      <div className="page-header">
        <h1>Spiele</h1>
        <div className="row row--wrap">
          <select
            value={playerId ?? ''}
            onChange={(e) => navigate(gamesHref(e.target.value ? Number(e.target.value) : undefined, period))}
            aria-label="Nach Spieler filtern"
          >
            <option value="">Alle Spieler</option>
            <PlayerOptions players={players.data ?? []} />
          </select>
          <PeriodJump period={period} years={years} onChange={(p) => navigate(gamesHref(playerId, p))} />
          <a className="button button--primary" href="/games/new">
            + Neues Spiel
          </a>
        </div>
      </div>

      {period && (
        <p className="muted small">
          Ab {formatPeriod(period)} und älter · <a href={gamesHref(playerId)}>Zu den neuesten Spielen</a>
        </p>
      )}

      {games.loading && !games.games && <p className="muted">Lade Spiele …</p>}
      {games.games?.length === 0 &&
        (period !== undefined ? (
          <div className="empty">
            Keine Spiele {playerId !== undefined && `mit ${playerName ?? 'diesem Spieler'} `}bis einschließlich{' '}
            {formatPeriod(period)}. <a href={gamesHref(playerId)}>Zu den neuesten Spielen</a>.
          </div>
        ) : playerId === undefined ? (
          <div className="empty">
            Noch keine Spiele erfasst. <a href="/games/new">Jetzt das erste Spiel anlegen</a>.
          </div>
        ) : (
          <div className="empty">
            Keine Spiele mit {playerName ?? 'diesem Spieler'}. <a href={gamesHref()}>Alle Spiele anzeigen</a>.
          </div>
        ))}

      {running.length > 0 && (
        <div className="card running-games">
          <div className="running-games__head">
            <h2>Läuft gerade{running.length > MAX_RUNNING_SHOWN && ` (${running.length})`}</h2>
            {running.length > MAX_RUNNING_SHOWN && (
              <button type="button" className="button button--small" aria-expanded={showAllRunning} onClick={() => setShowAllRunning(!showAllRunning)}>
                {showAllRunning ? 'Weniger anzeigen' : `Alle ${running.length} anzeigen`}
              </button>
            )}
          </div>
          <ul>
            {(showAllRunning ? running : running.slice(0, MAX_RUNNING_SHOWN)).map(({ game, number }) => (
              <li key={game.id}>
                <span>
                  <strong>
                    {formatDate(game.playedOn)} · Spiel {number}
                  </strong>
                  <span className="muted small">
                    {' '}
                    {game.entries.map((e) => `${e.playerName} ${e.score}`).join(' · ')}
                  </span>
                </span>
                {/* Sichtbar reicht „Weiterspielen“ neben dem Spiel; für Screenreader-Linklisten muss das Spiel im Namen stehen. */}
                <a className="button button--primary" href={`/games/${game.id}`}>
                  Weiterspielen
                  <span className="visually-hidden">
                    : Spiel {number} vom {formatDate(game.playedOn)}
                  </span>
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
 * Spieler als Optionen. Haben manche länger als 12 Monate nicht gespielt (über die Jahre ausgeschieden), stehen die
 * aktiven in einer eigenen Gruppe vorne; sonst eine einfache Liste wie bisher.
 */
function PlayerOptions({ players }: { players: Player[] }) {
  const { active, inactive } = useMemo(() => splitByActivity(players), [players])
  const options = (list: Player[]) =>
    list.map((p) => (
      <option key={p.id} value={p.id}>
        {p.name}
      </option>
    ))
  if (active.length === 0 || inactive.length === 0) return options(players)
  return (
    <>
      <optgroup label="Aktiv (letzte 12 Monate)">{options(active)}</optgroup>
      <optgroup label="Länger nicht gespielt">{options(inactive)}</optgroup>
    </>
  )
}

/**
 * Sprung zu einem Zeitraum in zwei Schritten, damit die Auswahl auch nach vielen Jahren kurz bleibt: erst das Jahr,
 * dann bei Bedarf ein Monat darin. Ein Zeitraum aus der URL ohne Spiele (etwa nach Wechsel des Spielers) bleibt
 * auswählbar, damit die Auswahl zur Liste passt.
 */
function PeriodJump({
  period,
  years,
  onChange,
}: {
  period: Period | undefined
  years: GameYear[] | undefined
  onChange: (period: Period | undefined) => void
}) {
  const year = period && periodYear(period)
  const month = period && periodMonth(period)
  const months = years?.find((y) => y.year === year)?.months ?? []

  return (
    <>
      <select
        className="period-jump period-jump--year"
        value={year ?? ''}
        onChange={(e) => onChange(e.target.value || undefined)}
        aria-label="Zu Jahr springen"
      >
        <option value="">Neueste Spiele</option>
        {year && years && !years.some((y) => y.year === year) && <option value={year}>{year}</option>}
        {years?.map((y) => (
          <option key={y.year} value={y.year}>
            {y.year} ({daysLabel(y.days)})
          </option>
        ))}
      </select>
      {/* Immer sichtbar (ohne Jahr gesperrt), damit beim Wählen eines Jahres nichts eingeblendet wird und verrutscht */}
      <select
        className="period-jump period-jump--month"
        value={period ?? ''}
        onChange={(e) => onChange(e.target.value)}
        disabled={!year}
        aria-label="Zu Monat springen"
      >
        {year ? <option value={year}>Alle Monate</option> : <option value="">Monat</option>}
        {month && years && !months.some((m) => m.month === month) && (
          <option value={month}>{formatMonthName(month)}</option>
        )}
        {months.map((m) => (
          <option key={m.month} value={m.month}>
            {formatMonthName(m.month)} ({daysLabel(m.days)})
          </option>
        ))}
      </select>
    </>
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
  const running = isRunning(game)

  return (
    <a className="card game-card" href={`/games/${game.id}`}>
      <div className="game-card__head">
        <span className="game-card__title">
          <strong>Spiel {number}</strong>
          {showLocation && game.location && <span className="muted">{game.location}</span>}
        </span>
        {running && <span className="chip chip--live">läuft</span>}
        <span className="game-card__open" aria-hidden="true">
          ›
        </span>
      </div>
      <ul className="game-card__entries">
        {game.entries.map((e) => (
          <li key={e.playerId} className={best !== null && e.score === best ? 'winner' : undefined}>
            <span>
              {best !== null && e.score === best && <span aria-label="Sieger">🏆 </span>}
              {e.playerName}
            </span>
            <span className="score">{e.score}</span>
          </li>
        ))}
      </ul>
      {game.notes && <p className="muted small game-card__notes">{game.notes}</p>}
    </a>
  )
}
