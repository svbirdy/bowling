import { useMemo } from 'react'
import '../lib/charts.ts'
import { AttendanceView } from '../components/AttendanceView.tsx'
import { EveningView } from '../components/EveningView.tsx'
import { FormArrow } from '../components/FormArrow.tsx'
import { HandicapView } from '../components/HandicapView.tsx'
import { FrameAnalysis } from '../components/FrameAnalysis.tsx'
import { HeadToHeadView } from '../components/HeadToHeadView.tsx'
import { PlayerComparisonChart } from '../components/PlayerComparisonChart.tsx'
import { PlayerRadar } from '../components/PlayerRadar.tsx'
import { RangeFilter } from '../components/RangeFilter.tsx'
import { FEED_LENGTH, RecordsView } from '../components/RecordsView.tsx'
import { ScoreDistributionChart } from '../components/ScoreDistributionChart.tsx'
import { ScoreTrendChart } from '../components/ScoreTrendChart.tsx'
import { TeamComparison } from '../components/TeamComparison.tsx'
import { api } from '../lib/api.ts'
import { DEFAULT_RANGE, resolveRange, type DateRange, type RangeKey } from '../lib/dateRange.ts'
import { formatDate, formatNumber } from '../lib/format.ts'
import { FORM_WINDOW, formByPlayer } from '../lib/form.ts'
import { buildProfiles, MIN_GAMES } from '../lib/playerProfile.ts'
import { playerHref, statsHref, type AttendanceParams, type StatsTab } from '../lib/router.ts'
import { useAsync } from '../lib/useAsync.ts'
import { useScoreHistory } from '../lib/useScoreHistory.ts'
import { HistoryProgress } from '../components/HistoryProgress.tsx'
import { ScrollTable } from '../components/ScrollTable.tsx'
import { PlayerFilter } from '../components/PlayerFilter.tsx'
import type { PlayerStats } from '../lib/types.ts'

const TABS: { tab: StatsTab; label: string }[] = [
  { tab: 'overview', label: 'Übersicht' },
  { tab: 'evenings', label: 'Abende' },
  { tab: 'attendance', label: 'Anwesenheit' },
  { tab: 'frames', label: 'Frames' },
  { tab: 'teams', label: 'Teams' },
  { tab: 'profile', label: 'Profil' },
  { tab: 'records', label: 'Rekorde' },
  { tab: 'duels', label: 'Duelle' },
  { tab: 'handicap', label: 'Handicap' },
]

export function StatsPage({ tab, range, year, team }: { tab: StatsTab; range: RangeKey } & AttendanceParams) {
  const dates = useMemo(() => resolveRange(range), [range])

  return (
    <section className="stack">
      <div className="page-header">
        <div className="row row--wrap">
          <h1>Statistik</h1>
          <nav className="segmented" aria-label="Statistik-Bereiche">
            {TABS.map((t) => (
              <a key={t.tab} href={statsHref(t.tab, range)} aria-current={t.tab === tab ? 'page' : undefined}>
                {t.label}
              </a>
            ))}
          </nav>
        </div>
        {/* Das Team bleibt bei einem anderen Zeitraum, das Jahr nicht (es liegt vielleicht nicht darin). */}
        <RangeFilter value={range} dates={dates} hrefFor={(r) => statsHref(tab, r, { team })} />
      </div>

      {/* key: beim Wechsel des Zeitraums Auswahlen in den Diagrammen zurücksetzen */}
      <TabContent key={range} tab={tab} range={dates} rangeKey={range} isFiltered={range !== DEFAULT_RANGE} year={year} team={team} />
    </section>
  )
}

/** AttendanceParams: nur im Reiter Anwesenheit (Jahr und Team aus der URL) */
interface TabProps extends AttendanceParams {
  range: DateRange
  rangeKey: RangeKey
  isFiltered: boolean
}

const TAB_CONTENT: Record<StatsTab, (props: TabProps) => React.JSX.Element> = {
  overview: OverviewTab,
  evenings: EveningsTab,
  attendance: AttendanceTab,
  frames: FramesTab,
  teams: TeamsTab,
  profile: ProfileTab,
  records: RecordsTab,
  duels: DuelsTab,
  handicap: HandicapTab,
}

function TabContent({ tab, ...props }: TabProps & { tab: StatsTab }) {
  const Content = TAB_CONTENT[tab]
  return <Content {...props} />
}

/** Hinweis, wenn im Zeitraum nichts gespielt wurde. */
function emptyText(isFiltered: boolean) {
  return isFiltered ? 'Keine abgeschlossenen Spiele im gewählten Zeitraum.' : 'Noch keine abgeschlossenen Spiele.'
}

function DuelsTab({ range, isFiltered }: TabProps) {
  const history = useScoreHistory(range)
  return (
    <>
      <HistoryProgress history={history} />
      {history.error && <div className="alert">{history.error.message}</div>}
      {history.data?.length === 0 && <div className="empty">{emptyText(isFiltered)}</div>}
      {!!history.data?.length && <HeadToHeadView history={history.data} />}
    </>
  )
}

function RecordsTab({ range, isFiltered }: TabProps) {
  const records = useAsync(() => api.records(range, { events: FEED_LENGTH }), [range.from, range.to])
  return (
    <>
      {records.error && <div className="alert">{records.error.message}</div>}
      {records.data && records.data.players.length === 0 && <div className="empty">{emptyText(false)}</div>}
      {records.data && records.data.players.length > 0 && <RecordsView records={records.data} isFiltered={isFiltered} />}
    </>
  )
}

function ProfileTab({ range, isFiltered }: TabProps) {
  const frames = useAsync(() => api.frameStats(range), [range.from, range.to])
  const profiles = useMemo(() => (frames.data ? buildProfiles(frames.data) : null), [frames.data])

  return (
    <>
      {frames.error && <div className="alert">{frames.error.message}</div>}
      {profiles && !profiles.group && (
        <div className="empty">
          Noch kein Spieler mit mindestens {MIN_GAMES} abgeschlossenen Spielen{isFiltered ? ' im gewählten Zeitraum' : ''}.
        </div>
      )}
      {profiles?.group && <PlayerRadar players={profiles.players} group={profiles.group} />}
    </>
  )
}

function TeamsTab({ range }: TabProps) {
  const teams = useAsync(() => api.teamStats(range), [range.from, range.to])
  return (
    <>
      {teams.error && <div className="alert">{teams.error.message}</div>}
      {teams.data?.length === 0 && (
        <div className="empty">
          Noch keine Teams angelegt. Teams lassen sich unter <a href="/teams">Teams</a> anlegen und auf der Seite <a href="/players">Spieler</a> zuordnen.
        </div>
      )}
      {!!teams.data?.length && (
        <>
          <p className="muted small note">
            Zuordnung nach aktueller Teamzugehörigkeit: Wechselt ein Spieler das Team, zählen auch seine früheren Spiele für das neue
            Team. Spieler ohne Team werden nicht berücksichtigt.
          </p>
          <TeamComparison teams={teams.data} />
        </>
      )}
    </>
  )
}

function FramesTab({ range, isFiltered }: TabProps) {
  const frames = useAsync(() => api.frameStats(range), [range.from, range.to])
  return (
    <>
      {frames.error && <div className="alert">{frames.error.message}</div>}
      {frames.data?.length === 0 && <div className="empty">{emptyText(isFiltered)}</div>}
      {!!frames.data?.length && <FrameAnalysis stats={frames.data} />}
    </>
  )
}

function OverviewTab({ range, rangeKey, isFiltered }: TabProps) {
  const stats = useAsync(() => api.stats(range), [range.from, range.to])
  const history = useScoreHistory(range)
  const error = stats.error ?? history.error
  const forms = useMemo(() => (history.data ? formByPlayer(history.data) : null), [history.data])

  return (
    <>
      <HistoryProgress history={history} />
      {error && <div className="alert">{error.message}</div>}
      {stats.data?.length === 0 && <div className="empty">Noch keine Spieler vorhanden.</div>}
      {!!stats.data?.length && history.data?.length === 0 && <div className="empty">{emptyText(isFiltered)}</div>}

      {!!history.data?.length && <ScoreTrendChart history={history.data} />}
      {!!history.data?.length && !!stats.data?.length && <PlayerComparisonChart stats={stats.data} />}
      {!!history.data?.length && <ScoreDistributionChart history={history.data} />}

      {!!stats.data?.length && (
        <PlayerFilter items={stats.data} name={(s) => s.playerName} limit={TABLE_ROWS}>
          {(rows) => <PlayerTable rows={rows} all={stats.data!} forms={forms} rangeKey={rangeKey} />}
        </PlayerFilter>
      )}
    </>
  )
}

/** So viele Spieler zeigt die Tabelle der Übersicht ohne Suche (nach Schnitt, die besten zuerst). */
const TABLE_ROWS = 25

function PlayerTable({
  rows,
  all,
  forms,
  rangeKey,
}: {
  /** anzuzeigende Zeilen */
  rows: PlayerStats[]
  /** alle Spieler in Rangfolge, für den Platz */
  all: PlayerStats[]
  forms: ReturnType<typeof formByPlayer> | null
  rangeKey: RangeKey
}) {
  const ranks = useMemo(() => new Map(all.map((s, i) => [s.playerId, i + 1])), [all])
  return (
    <ScrollTable className="card" label="Spielertabelle">
      <table className="table table--wrap-head">
        <thead>
          <tr>
            <th>#</th>
            <th>Spieler</th>
            <th className="num">Spiele</th>
            <th className="num">Schnitt</th>
            <th className="num" title={`Schnitt der letzten ${FORM_WINDOW} Spiele gegenüber den Spielen davor`}>
              Form
            </th>
            <th className="num">Bestes</th>
            <th className="num">Schwächstes</th>
            <th className="num">Strikes / Spiel</th>
            <th className="num">Spares / Spiel</th>
            <th className="num">Siege</th>
            <th>Letzte Ergebnisse</th>
            <th>Zuletzt gespielt</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((s) => (
            <tr key={s.playerId}>
              <td className="muted">{s.gamesCompleted > 0 ? ranks.get(s.playerId) : '–'}</td>
              <td>
                <a className="player-link" href={playerHref(s.playerId, rangeKey)}>
                  <strong>{s.playerName}</strong>
                </a>
              </td>
              <td className="num">{s.gamesCompleted}</td>
              <td className="num">
                <strong>{formatNumber(s.average)}</strong>
              </td>
              <td className="num">
                <FormArrow form={forms?.get(s.playerId) ?? null} />
              </td>
              <td className="num">{formatNumber(s.best)}</td>
              <td className="num">{formatNumber(s.worst)}</td>
              <td className="num">{formatNumber(s.strikesPerGame)}</td>
              <td className="num">{formatNumber(s.sparesPerGame)}</td>
              <td className="num">{s.wins}</td>
              <td>
                <span className="recent">
                  {s.recentScores.map((score, i) => (
                    <span key={i} className={score === s.best ? 'recent__best' : undefined}>
                      {score}
                    </span>
                  ))}
                </span>
              </td>
              <td className="muted">{s.lastPlayedOn ? formatDate(s.lastPlayedOn) : '–'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollTable>
  )
}

function EveningsTab({ range, rangeKey, isFiltered }: TabProps) {
  const history = useScoreHistory(range)
  return (
    <>
      <HistoryProgress history={history} />
      {history.error && <div className="alert">{history.error.message}</div>}
      {history.data?.length === 0 && <div className="empty">{emptyText(isFiltered)}</div>}
      {!!history.data?.length && <EveningView history={history.data} range={rangeKey} />}
    </>
  )
}

function AttendanceTab({ range, rangeKey, isFiltered, year, team }: TabProps) {
  const history = useScoreHistory(range)
  return (
    <>
      <HistoryProgress history={history} />
      {history.error && <div className="alert">{history.error.message}</div>}
      {history.data?.length === 0 && <div className="empty">{emptyText(isFiltered)}</div>}
      {!!history.data?.length && <AttendanceView history={history.data} range={rangeKey} year={year} team={team} />}
    </>
  )
}

function HandicapTab({ range, rangeKey, isFiltered }: TabProps) {
  // Immer alle Spiele laden: Das Handicap eines Abends hängt von den Spielen davor ab, auch vor dem Zeitraum.
  const history = useScoreHistory()
  return (
    <>
      <HistoryProgress history={history} />
      {history.error && <div className="alert">{history.error.message}</div>}
      {history.data && <HandicapView history={history.data} range={range} rangeKey={rangeKey} isFiltered={isFiltered} />}
    </>
  )
}
