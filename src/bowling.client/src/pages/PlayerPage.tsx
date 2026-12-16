import { useMemo } from 'react'
import '../lib/charts.ts'
import { FormArrow } from '../components/FormArrow.tsx'
import { FrameAnalysis } from '../components/FrameAnalysis.tsx'
import { MilestoneLegend } from '../components/MilestoneLegend.tsx'
import { PlayerFormChart } from '../components/PlayerFormChart.tsx'
import { PlayerRadar } from '../components/PlayerRadar.tsx'
import { RangeFilter } from '../components/RangeFilter.tsx'
import { api } from '../lib/api.ts'
import { DEFAULT_RANGE, resolveRange, type RangeKey } from '../lib/dateRange.ts'
import { formatDate, formatNumber, formatPercent } from '../lib/format.ts'
import { computeForm, describeForm, FORM_MIN_BEFORE, FORM_WINDOW } from '../lib/form.ts'
import { duelColor } from '../lib/headToHead.ts'
import { MILESTONE_ICONS } from '../lib/milestones.ts'
import { opponentRecords, overallAverage, playerGames, type OpponentRecord, type PlayerGame } from '../lib/playerDetail.ts'
import { buildProfiles, MIN_GAMES } from '../lib/playerProfile.ts'
import { playerHref } from '../lib/router.ts'
import type { PlayerStats, RecordBook } from '../lib/types.ts'
import { useAsync } from '../lib/useAsync.ts'
import { useScoreHistory } from '../lib/useScoreHistory.ts'
import { HistoryProgress } from '../components/HistoryProgress.tsx'
import { PlayerFilter } from '../components/PlayerFilter.tsx'
import { ScrollTable } from '../components/ScrollTable.tsx'

/** So viele Gegner zeigt die Spielerseite ohne Suche (die häufigsten) */
const OPPONENT_ROWS = 15

const RECENT_GAMES = 15
const RECENT_EVENTS = 10

interface Props {
  playerId: number
  range: RangeKey
}

/** Detailseite eines Spielers: Kennzahlen, Formkurve, Profil, Frames, Gegner, Meilensteine und letzte Spiele. */
export function PlayerPage({ playerId, range }: Props) {
  const dates = useMemo(() => resolveRange(range), [range])
  const isFiltered = range !== DEFAULT_RANGE
  const deps = [dates.from, dates.to]

  const players = useAsync(() => api.players.list(), [])
  const stats = useAsync(() => api.stats(dates), deps)
  const history = useScoreHistory(dates)
  const frames = useAsync(() => api.frameStats(dates), deps)
  const records = useAsync(() => api.records(dates, { playerId, events: RECENT_EVENTS }), [...deps, playerId])

  const player = players.data?.find((p) => p.id === playerId)
  const own = stats.data?.find((s) => s.playerId === playerId)
  const error = players.error ?? stats.error ?? history.error ?? frames.error ?? records.error

  const derived = useMemo(() => {
    if (!history.data) return null
    return {
      games: playerGames(history.data, playerId),
      opponents: opponentRecords(history.data, playerId),
      groupAverage: overallAverage(history.data),
    }
  }, [history.data, playerId])

  const profiles = useMemo(
    () => (frames.data && history.data ? buildProfiles(frames.data, history.data) : null),
    [frames.data, history.data],
  )
  const profile = profiles?.players.find((p) => p.playerId === playerId)
  const hasFrames = frames.data?.some((f) => f.playerId === playerId) ?? false

  if (players.data && !player) {
    return (
      <section className="stack">
        <a className="back-link" href="#/players">
          ← Alle Spieler
        </a>
        <div className="alert">Diesen Spieler gibt es nicht (mehr).</div>
      </section>
    )
  }

  return (
    <section className="stack">
      <div className="page-header">
        <div className="stack stack--tight">
          <a className="back-link" href="#/players">
            ← Alle Spieler
          </a>
          <div className="row row--wrap">
            <h1>{player?.name ?? '…'}</h1>
            {player?.teamName && <span className="chip chip--team">Team {player.teamName}</span>}
          </div>
        </div>
        <RangeFilter value={range} dates={dates} hrefFor={(r) => playerHref(playerId, r)} />
      </div>

      {error && <div className="alert">{error.message}</div>}
      <HistoryProgress history={history} />

      {own && derived && own.gamesCompleted === 0 && (
        <div className="empty">
          {isFiltered ? 'Keine abgeschlossenen Spiele im gewählten Zeitraum.' : 'Noch keine abgeschlossenen Spiele.'}
        </div>
      )}

      {own && derived && own.gamesCompleted > 0 && (
        <>
          <KpiRow stats={own} groupAverage={derived.groupAverage} games={derived.games} />
          <PlayerFormChart games={derived.games} groupAverage={derived.groupAverage} />

          {profiles?.group && profile ? (
            <PlayerRadar players={[profile]} group={profiles.group} playerId={playerId} />
          ) : (
            <div className="empty">
              Das Spielerprofil erscheint ab {MIN_GAMES} abgeschlossenen Spielen{isFiltered ? ' im gewählten Zeitraum' : ''}.
            </div>
          )}

          {frames.data && hasFrames && <FrameAnalysis stats={frames.data} playerId={playerId} />}

          <div className="chart-grid">
            <OpponentsCard opponents={derived.opponents} range={range} />
            {records.data && <MilestonesCard records={records.data} playerId={playerId} isFiltered={isFiltered} />}
          </div>

          <RecentGames games={derived.games} />
        </>
      )}
    </section>
  )
}

function KpiRow({ stats, groupAverage, games }: { stats: PlayerStats; groupAverage: number | null; games: PlayerGame[] }) {
  const withOthers = games.filter((g) => g.participants > 1).length
  const diff = stats.average !== null && groupAverage !== null ? Math.round((stats.average - groupAverage) * 10) / 10 : null
  const form = computeForm(games.map((g) => g.score))

  return (
    <div className="kpi-grid kpi-grid--compact">
      <Kpi label="Spiele" value={String(stats.gamesCompleted)} note={stats.lastPlayedOn ? `zuletzt ${formatDate(stats.lastPlayedOn)}` : ''} />
      <Kpi
        label="Schnitt"
        value={formatNumber(stats.average)}
        note={diff === null ? '' : `${diff >= 0 ? '+' : '−'}${formatNumber(Math.abs(diff))} zum Schnitt aller (${formatNumber(groupAverage)})`}
      />
      <Kpi
        label="Form"
        value={<FormArrow form={form} />}
        note={form ? `letzte ${FORM_WINDOW}: ${formatNumber(form.recent)} · davor: ${formatNumber(form.before)}` : `ab ${FORM_WINDOW + FORM_MIN_BEFORE} Spielen im Zeitraum`}
        hint={describeForm(form)}
      />
      <Kpi label="Bestes Spiel" value={formatNumber(stats.best)} note={`schwächstes: ${formatNumber(stats.worst)}`} />
      <Kpi label="Strikes / Spiel" value={formatNumber(stats.strikesPerGame)} note={`${stats.strikes} insgesamt`} />
      <Kpi label="Spares / Spiel" value={formatNumber(stats.sparesPerGame)} note={`${stats.spares} insgesamt`} />
      <Kpi
        label="Siege"
        value={String(stats.wins)}
        note={withOthers > 0 ? `${formatPercent(stats.wins / withOthers)} von ${withOthers} Spielen mit Gegnern` : 'noch keine Spiele mit Gegnern'}
      />
    </div>
  )
}

function Kpi({ label, value, note, hint }: { label: string; value: React.ReactNode; note: string; hint?: string }) {
  return (
    <div className="kpi" title={hint}>
      <span className="kpi__label">{label}</span>
      <span className="kpi__value">{value}</span>
      <span className="kpi__compare">{note}</span>
    </div>
  )
}

function OpponentsCard({ opponents, range }: { opponents: OpponentRecord[]; range: RangeKey }) {
  return (
    <div className="card stack">
      <div>
        <h2>Gegner</h2>
        <span className="muted small">Bilanz aus gemeinsamen Spielen · höhere Punktzahl gewinnt das Duell</span>
      </div>
      {opponents.length === 0 ? (
        <div className="muted">Noch keine gemeinsamen Spiele mit anderen.</div>
      ) : (
        // Häufigste Gegner zuerst; bei vielen nur die ersten, der Rest über Suche oder „Alle anzeigen“.
        <PlayerFilter items={opponents} name={(o) => o.name} label="Gegner suchen" limit={OPPONENT_ROWS} barInside>
          {(rows, bar) => (
            <>
              {bar}
              <ScrollTable label="Gegner">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Gegner</th>
                      <th className="num">Spiele</th>
                      <th className="num" title="Siege – Unentschieden – Niederlagen">
                        S – U – N
                      </th>
                      <th className="num">Gewonnen</th>
                      <th className="num" title="Eigener Schnitt : Schnitt des Gegners in den gemeinsamen Spielen">
                        Ø gemeinsam
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((o) => (
                      <tr key={o.id}>
                        <td>
                          <a className="player-link" href={playerHref(o.id, range)}>
                            {o.name}
                          </a>
                        </td>
                        <td className="num">{o.games}</td>
                        <td className="num">
                          {o.wins} – {o.ties} – {o.losses}
                        </td>
                        <td className="num">
                          <span className="share-pill" style={duelColor(o.colorShare)}>
                            {formatPercent(o.share)}
                          </span>
                        </td>
                        <td className="num">
                          {formatNumber(o.averageOwn)} : {formatNumber(o.averageOpponent)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </ScrollTable>
            </>
          )}
        </PlayerFilter>
      )}
    </div>
  )
}

function MilestonesCard({ records, playerId, isFiltered }: { records: RecordBook; playerId: number; isFiltered: boolean }) {
  const reached = new Map(records.players.find((p) => p.playerId === playerId)?.milestones.map((m) => [m.key, m]) ?? [])
  const events = records.events.filter((e) => e.playerId === playerId).slice(-RECENT_EVENTS).reverse()
  const descriptions = new Map(records.definitions.map((d) => [d.key, d.description]))
  const chipTitle = (key: string) => {
    const m = reached.get(key)
    return m ? `${descriptions.get(key)} – zuletzt ${m.lastDetail} am ${formatDate(m.lastOn)}` : descriptions.get(key)
  }
  const placements = records.categories.flatMap((c) => {
    const index = c.top.findIndex((e) => e.playerId === playerId)
    return index < 0 ? [] : [{ category: c, rank: index + 1, entry: c.top[index] }]
  })

  return (
    <div className="card stack">
      <div>
        <h2>Rekorde & Meilensteine</h2>
        <span className="muted small">Erreichte Meilensteine immer über alle Spiele{isFiltered && ' · Bestenlisten und Ereignisse im gewählten Zeitraum'}</span>
      </div>

      <ul className="milestone-chips">
        {records.definitions.map((d) => {
          const m = reached.get(d.key)
          return (
            <li key={d.key} className={m ? 'milestone-chip' : 'milestone-chip milestone-chip--missing'} title={chipTitle(d.key)}>
              <span className="badge" aria-hidden="true">
                {MILESTONE_ICONS[d.key]}
              </span>
              <span>
                {d.title}
                <span className="muted small">
                  {m ? ` · ${formatDate(m.firstOn)}${m.count > 1 ? ` · ×${m.count}` : ''}` : ' · noch nicht erreicht'}
                </span>
              </span>
            </li>
          )
        })}
      </ul>

      <MilestoneLegend definitions={records.definitions} />

      {placements.length > 0 && (
        <div className="stack stack--tight">
          <h3>In den Bestenlisten</h3>
          <ul className="milestone-feed">
            {placements.map(({ category, rank, entry }) => (
              <li key={category.key}>
                <span className="badge" aria-hidden="true">
                  {rank}.
                </span>
                <span className="milestone-feed__text">
                  {category.title}
                  <span className="muted small">
                    {' '}
                    – {formatNumber(entry.value)} {category.unit}
                  </span>
                </span>
                <a className="milestone-feed__date" href={`#/games/${entry.gameId}`}>
                  {formatDate(entry.playedOn)}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}

      {events.length > 0 && (
        <div className="stack stack--tight">
          <h3>Zuletzt erreicht</h3>
          <ul className="milestone-feed">
            {events.map((e, i) => (
              <li key={`${e.gameId}-${e.key}-${i}`} title={`${descriptions.get(e.key)} – ${e.detail}`}>
                <span className="badge" aria-hidden="true">
                  {MILESTONE_ICONS[e.key]}
                </span>
                <span className="milestone-feed__text">
                  {e.title}
                  <span className="muted small"> – {e.detail}</span>
                </span>
                <a className="milestone-feed__date" href={`#/games/${e.gameId}`}>
                  {formatDate(e.playedOn)}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

function RecentGames({ games }: { games: PlayerGame[] }) {
  const recent = games.slice(-RECENT_GAMES).reverse()
  const best = Math.max(...games.map((g) => g.score))

  return (
    <ScrollTable className="card" label="Letzte Spiele">
      <div className="table-caption">
        <h2>Letzte Spiele</h2>
        <span className="muted small">
          {recent.length < games.length ? `Die letzten ${recent.length} von ${games.length} Spielen` : `${games.length} ${games.length === 1 ? 'Spiel' : 'Spiele'}`}
        </span>
      </div>
      <table className="table">
        <thead>
          <tr>
            <th>Datum</th>
            <th className="num">Ergebnis</th>
            <th className="num">Platz</th>
            <th>
              <span className="visually-hidden">Spielzettel</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {recent.map((g) => (
            <tr key={g.gameId}>
              <td>{formatDate(g.playedOn)}</td>
              <td className="num">{g.score === best ? <strong className="score-best">{g.score}</strong> : g.score}</td>
              <td className="num">{g.participants > 1 ? `${g.rank}. von ${g.participants}` : <span className="muted">allein</span>}</td>
              <td className="num">
                <a href={`#/games/${g.gameId}`}>Spielzettel</a>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollTable>
  )
}
