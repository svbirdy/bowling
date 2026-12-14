import { useMemo } from 'react'
import '../lib/charts.ts'
import { FrameAnalysis } from '../components/FrameAnalysis.tsx'
import { HeadToHeadView } from '../components/HeadToHeadView.tsx'
import { PlayerComparisonChart } from '../components/PlayerComparisonChart.tsx'
import { PlayerRadar } from '../components/PlayerRadar.tsx'
import { RecordsView } from '../components/RecordsView.tsx'
import { ScoreDistributionChart } from '../components/ScoreDistributionChart.tsx'
import { ScoreTrendChart } from '../components/ScoreTrendChart.tsx'
import { TeamComparison } from '../components/TeamComparison.tsx'
import { api } from '../lib/api.ts'
import { formatDate, formatNumber } from '../lib/format.ts'
import { buildProfiles, MIN_GAMES } from '../lib/playerProfile.ts'
import type { StatsTab } from '../lib/router.ts'
import { useAsync } from '../lib/useAsync.ts'

const TABS: { tab: StatsTab; href: string; label: string }[] = [
  { tab: 'overview', href: '#/stats', label: 'Übersicht' },
  { tab: 'frames', href: '#/stats/frames', label: 'Frames' },
  { tab: 'teams', href: '#/stats/teams', label: 'Teams' },
  { tab: 'profile', href: '#/stats/profile', label: 'Profil' },
  { tab: 'records', href: '#/stats/records', label: 'Rekorde' },
  { tab: 'duels', href: '#/stats/duels', label: 'Duelle' },
]

export function StatsPage({ tab }: { tab: StatsTab }) {
  return (
    <section className="stack">
      <div className="page-header">
        <div className="row row--wrap">
          <h1>Statistik</h1>
          <nav className="segmented" aria-label="Statistik-Bereiche">
            {TABS.map((t) => (
              <a key={t.tab} href={t.href} aria-current={t.tab === tab ? 'page' : undefined}>
                {t.label}
              </a>
            ))}
          </nav>
        </div>
        <span className="muted small">Berücksichtigt nur abgeschlossene Spiele</span>
      </div>

      <TabContent tab={tab} />
    </section>
  )
}

const TAB_CONTENT: Record<StatsTab, () => React.JSX.Element> = {
  overview: OverviewTab,
  frames: FramesTab,
  teams: TeamsTab,
  profile: ProfileTab,
  records: RecordsTab,
  duels: DuelsTab,
}

function TabContent({ tab }: { tab: StatsTab }) {
  const Content = TAB_CONTENT[tab]
  return <Content />
}

function DuelsTab() {
  const history = useAsync(() => api.scoreHistory(), [])
  return (
    <>
      {history.error && <div className="alert">{history.error.message}</div>}
      {history.data && <HeadToHeadView history={history.data} />}
    </>
  )
}

function RecordsTab() {
  const records = useAsync(() => api.records(), [])
  return (
    <>
      {records.error && <div className="alert">{records.error.message}</div>}
      {records.data && records.data.players.length === 0 && <div className="empty">Noch keine abgeschlossenen Spiele.</div>}
      {records.data && records.data.players.length > 0 && <RecordsView records={records.data} />}
    </>
  )
}

function ProfileTab() {
  const frames = useAsync(() => api.frameStats(), [])
  const history = useAsync(() => api.scoreHistory(), [])
  const error = frames.error ?? history.error
  const profiles = useMemo(
    () => (frames.data && history.data ? buildProfiles(frames.data, history.data) : null),
    [frames.data, history.data],
  )

  return (
    <>
      {error && <div className="alert">{error.message}</div>}
      {profiles && !profiles.group && (
        <div className="empty">Noch kein Spieler mit mindestens {MIN_GAMES} abgeschlossenen Spielen.</div>
      )}
      {profiles?.group && <PlayerRadar players={profiles.players} group={profiles.group} />}
    </>
  )
}

function TeamsTab() {
  const teams = useAsync(() => api.teamStats(), [])
  return (
    <>
      {teams.error && <div className="alert">{teams.error.message}</div>}
      {teams.data?.length === 0 && (
        <div className="empty">
          Noch keine Teams angelegt. Teams lassen sich auf der <a href="#/players">Spielerseite</a> anlegen und zuordnen.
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

function FramesTab() {
  const frames = useAsync(() => api.frameStats(), [])
  return (
    <>
      {frames.error && <div className="alert">{frames.error.message}</div>}
      {frames.data?.length === 0 && <div className="empty">Noch keine abgeschlossenen Spiele.</div>}
      {!!frames.data?.length && <FrameAnalysis stats={frames.data} />}
    </>
  )
}

function OverviewTab() {
  const stats = useAsync(() => api.stats(), [])
  const history = useAsync(() => api.scoreHistory(), [])
  const error = stats.error ?? history.error

  return (
    <>
      {error && <div className="alert">{error.message}</div>}
      {stats.data?.length === 0 && <div className="empty">Noch keine Spieler vorhanden.</div>}

      {!!history.data?.length && <ScoreTrendChart history={history.data} />}
      {!!history.data?.length && !!stats.data?.length && <PlayerComparisonChart stats={stats.data} />}
      {!!history.data?.length && <ScoreDistributionChart history={history.data} />}

      {!!stats.data?.length && (
        <div className="card table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>#</th>
                <th>Spieler</th>
                <th className="num">Spiele</th>
                <th className="num">Schnitt</th>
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
              {stats.data.map((s, index) => (
                <tr key={s.playerId}>
                  <td className="muted">{s.gamesCompleted > 0 ? index + 1 : '–'}</td>
                  <td>
                    <strong>{s.playerName}</strong>
                  </td>
                  <td className="num">{s.gamesCompleted}</td>
                  <td className="num">
                    <strong>{formatNumber(s.average)}</strong>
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
        </div>
      )}
    </>
  )
}
