import { formatDate, formatNumber } from '../lib/format.ts'
import { formatShortDate } from '../lib/charts.ts'
import { MILESTONE_ICONS } from '../lib/milestones.ts'
import { MilestoneLegend } from './MilestoneLegend.tsx'
import { playerHref } from '../lib/router.ts'
import type { MilestoneDefinition, MilestoneEvent, RecordBook } from '../lib/types.ts'
import { SEARCH_FROM } from '../lib/playerSearch.ts'
import { PlayerFilter } from './PlayerFilter.tsx'
import { ScrollTable } from './ScrollTable.tsx'

/** Länge der Liste „Neueste Meilensteine“; so viele Ereignisse genügen vom Server. */
export const FEED_LENGTH = 12

/** So viele Spieler zeigt die Meilenstein-Tabelle ohne Suche */
const TABLE_ROWS = 25

interface Props {
  records: RecordBook
  /** Ein Zeitraum ist gewählt: Bestenlisten und Ereignisse gelten nur dafür. */
  isFiltered?: boolean
}

/** Bestenlisten, neueste Meilensteine und die Meilenstein-Übersicht je Spieler. */
export function RecordsView({ records, isFiltered = false }: Props) {
  // Bei vielen Spielern die mit den meisten Spielen zuerst: Die gekürzte Tabelle zeigt nur die ersten.
  const tablePlayers = records.players.length < SEARCH_FROM ? records.players : [...records.players].sort((a, b) => b.games - a.games)
  const feed = records.events.slice(-FEED_LENGTH).reverse()

  return (
    <div className="stack">
      <div className="records-grid">
        {records.categories.map((c) => (
          <div key={c.key} className="card record-card">
            <div>
              <h2>{c.title}</h2>
              <span className="muted small">{c.description}</span>
            </div>
            {c.top.length === 0 ? (
              <p className="muted small note">Noch kein Eintrag.</p>
            ) : (
              <ol className="record-list">
                {c.top.map((e, i) => (
                  <li key={e.playerId} className={i === 0 ? 'record-list__first' : undefined}>
                    <span className="record-list__rank">{i + 1}.</span>
                    <span className="record-list__name">{e.playerName}</span>
                    <span className="record-list__value">
                      {formatNumber(e.value)}
                    </span>
                    <a className="record-list__date" href={`#/games/${e.gameId}`} title={`Zum Spiel vom ${formatDate(e.playedOn)}`}>
                      {formatShortDate(e.playedOn)}
                    </a>
                  </li>
                ))}
              </ol>
            )}
          </div>
        ))}
      </div>

      <div className="card stack">
        <div>
          <h2>Neueste Meilensteine</h2>
          <span className="muted small">Die letzten {FEED_LENGTH} erreichten Meilensteine und persönlichen Bestleistungen{isFiltered && ' im gewählten Zeitraum'}</span>
        </div>
        {feed.length === 0 ? <p className="muted small note">Noch keine Meilensteine erreicht.</p> : <MilestoneFeed events={feed} definitions={records.definitions} />}
      </div>

      <PlayerFilter items={tablePlayers} name={(p) => p.playerName} limit={TABLE_ROWS} barInside>
        {(players, bar) => (
          <ScrollTable className="card" label="Meilensteine je Spieler">
            <div className="table-caption">
              <h2>Meilensteine je Spieler</h2>
              <span className="muted small">
                Datum des ersten Erreichens · ×n = wie oft insgesamt{isFiltered && ' · immer über alle Spiele, unabhängig vom Zeitraum'}
              </span>
            </div>
            {bar}
            <MilestoneLegend definitions={records.definitions} />
            <table className="table milestone-table">
              <thead>
                <tr>
                  <th>Spieler</th>
                  <th className="num">Spiele</th>
                  {records.definitions.map((d) => (
                    <th key={d.key} className="milestone-table__col" title={d.description}>
                      <span className="badge" aria-hidden="true">
                        {MILESTONE_ICONS[d.key]}
                      </span>
                      <span>{d.title}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {players.map((p) => {
                  const reached = new Map(p.milestones.map((m) => [m.key, m]))
                  return (
                    <tr key={p.playerId}>
                      <td>
                        <a className="player-link" href={playerHref(p.playerId)}>
                          <strong>{p.playerName}</strong>
                        </a>
                      </td>
                      <td className="num">{p.games}</td>
                      {records.definitions.map((d) => {
                        const m = reached.get(d.key)
                        return (
                          <td key={d.key} className="milestone-table__cell">
                            {m ? (
                              <a
                                href={`#/games/${m.firstGameId}`}
                                title={
                                  `${d.title} – ${d.description}. ` +
                                  (m.lastGameId === m.firstGameId
                                    ? `Erreicht am ${formatDate(m.firstOn)}: ${m.lastDetail}`
                                    : `Zuerst am ${formatDate(m.firstOn)}, zuletzt am ${formatDate(m.lastOn)}: ${m.lastDetail}`) +
                                  (m.count > 1 ? ` · ${m.count}× insgesamt` : '')
                                }
                              >
                                {formatShortDate(m.firstOn)}
                                {m.count > 1 && <span className="muted small"> ×{m.count}</span>}
                              </a>
                            ) : (
                              <span className="muted">–</span>
                            )}
                          </td>
                        )
                      })}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </ScrollTable>
        )}
      </PlayerFilter>
    </div>
  )
}

function MilestoneFeed({ events, definitions }: { events: MilestoneEvent[]; definitions: MilestoneDefinition[] }) {
  const descriptions = new Map(definitions.map((d) => [d.key, d.description]))
  return (
    <ul className="milestone-feed">
      {events.map((e, i) => (
        <li key={`${e.gameId}-${e.playerId}-${e.key}-${i}`} title={descriptions.get(e.key)}>
          <span className="badge" aria-hidden="true">
            {MILESTONE_ICONS[e.key]}
          </span>
          <span className="milestone-feed__text">
            <strong>{e.playerName}</strong> · {e.title}
            <span className="muted small"> – {e.detail}</span>
          </span>
          <a className="milestone-feed__date" href={`#/games/${e.gameId}`}>
            {formatDate(e.playedOn)}
          </a>
        </li>
      ))}
    </ul>
  )
}
