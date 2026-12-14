import { api } from '../lib/api.ts'
import { formatDate, formatNumber } from '../lib/format.ts'
import { useAsync } from '../lib/useAsync.ts'

export function StatsPage() {
  const stats = useAsync(() => api.stats(), [])

  return (
    <section className="stack">
      <div className="page-header">
        <h1>Statistik</h1>
        <span className="muted small">Berücksichtigt nur abgeschlossene Spiele</span>
      </div>

      {stats.error && <div className="alert">{stats.error.message}</div>}
      {stats.data?.length === 0 && <div className="empty">Noch keine Spieler vorhanden.</div>}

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
    </section>
  )
}
