import { useMemo, useState } from 'react'
import { Bar, Line } from 'react-chartjs-2'
import type { ChartData, ChartOptions } from 'chart.js'
import { MAX_SERIES } from '../lib/charts.ts'
import { buildEvening, gameNumberEffect, groupEvenings, MAX_GAME_NUMBER, multiGameEvenings, type Evening, type GameNumberStat, type PlayerEvening } from '../lib/evenings.ts'
import { formatDate, formatNumber } from '../lib/format.ts'
import { playerHref } from '../lib/router.ts'
import type { RangeKey } from '../lib/dateRange.ts'
import type { ScoreHistoryEntry } from '../lib/types.ts'
import { useChartColors } from '../lib/theme.ts'
import { SEARCH_FROM } from '../lib/playerSearch.ts'
import { PlayerFilter } from './PlayerFilter.tsx'
import { ScrollTable } from './ScrollTable.tsx'

const DEFAULT_SELECTION = 4
const ALL = -1

interface Props {
  history: ScoreHistoryEntry[]
  range: RangeKey
}

/** Abende: Verlauf eines gewählten Abends und Leistung nach dem wievielten Spiel des Abends. */
export function EveningView({ history, range }: Props) {
  // Über 20 Jahre sind das rund tausend Abende: Alle werden nur gruppiert, ausgewertet wird der angezeigte.
  const evenings = useMemo(() => groupEvenings(history), [history])
  const playerEvenings = useMemo(() => multiGameEvenings(evenings), [evenings])
  const [date, setDate] = useState(evenings[0]?.date)
  const index = Math.max(0, evenings.findIndex((e) => e.date === date))
  const entries = evenings[index]
  const evening = useMemo(() => buildEvening(entries), [entries])
  // Über viele Jahre erst das Jahr, dann der Abend darin: Eine Liste aller Abende wäre über tausend Einträge lang.
  const years = useMemo(() => [...new Set(evenings.map((e) => e.date.slice(0, 4)))], [evenings])
  const year = evening.date.slice(0, 4)
  const inYear = useMemo(() => evenings.filter((e) => e.date.startsWith(year)), [evenings, year])

  return (
    <div className="stack">
      <div className="card stack">
        <div className="chart-header">
          <div>
            <h2>Abendverlauf</h2>
            <span className="muted small">
              {evening.gameIds.length} {evening.gameIds.length === 1 ? 'Spiel' : 'Spiele'}
              {evening.rounds.length < evening.gameIds.length && ` auf mehreren Bahnen in ${evening.rounds.length} ${evening.rounds.length === 1 ? 'Runde' : 'Runden'}`} ·{' '}
              {evening.players.length} Spieler · Abendschnitt{' '}
              {formatNumber(evening.average)}
            </span>
          </div>
          <div className="evening-picker">
            <button
              type="button"
              className="button button--ghost"
              disabled={index >= evenings.length - 1}
              onClick={() => setDate(evenings[index + 1].date)}
              aria-label="Vorheriger Abend"
            >
              ‹
            </button>
            {years.length > 1 && (
              <select
                className="evening-picker__year"
                aria-label="Jahr"
                value={year}
                // Neuester Abend des gewählten Jahres (die Abende sind absteigend sortiert)
                onChange={(e) => setDate(evenings.find((x) => x.date.startsWith(e.target.value))?.date ?? date)}
              >
                {years.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            )}
            <select aria-label="Abend" value={evening.date} onChange={(e) => setDate(e.target.value)}>
              {inYear.map((e) => (
                <option key={e.date} value={e.date}>
                  {formatDate(e.date)} · {e.games} {e.games === 1 ? 'Spiel' : 'Spiele'}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="button button--ghost"
              disabled={index === 0}
              onClick={() => setDate(evenings[index - 1].date)}
              aria-label="Nächster Abend"
            >
              ›
            </button>
          </div>
        </div>

        {/* key: beim Wechsel des Abends die Spielerauswahl zurücksetzen */}
        <EveningChart key={evening.date} evening={evening} />
        <EveningTable evening={evening} range={range} />
      </div>

      <GameNumberCard playerEvenings={playerEvenings} />
    </div>
  )
}

function EveningChart({ evening }: { evening: Evening }) {
  // Spieler-ID → Farbplatz; ein Spieler behält seine Farbe, solange er ausgewählt ist.
  const [slots, setSlots] = useState<Map<number, number>>(
    () => new Map(evening.players.slice(0, DEFAULT_SELECTION).map((p, i) => [p.id, i])),
  )
  const full = slots.size >= MAX_SERIES
  const colors = useChartColors()

  function toggle(playerId: number) {
    const next = new Map(slots)
    if (next.has(playerId)) {
      next.delete(playerId)
    } else {
      const used = new Set(next.values())
      const free = colors.series.findIndex((_, i) => !used.has(i))
      if (free < 0) return
      next.set(playerId, free)
    }
    setSlots(next)
  }

  const chart = useMemo(() => {
    const labels = evening.rounds.map((_, i) => `Spiel ${i + 1}`)
    const data: ChartData<'line', (number | null)[], string> = {
      labels,
      datasets: evening.players
        .filter((p) => slots.has(p.id))
        .map((p) => {
          const color = colors.series[slots.get(p.id)!]
          return {
            label: p.name,
            data: p.scores,
            borderColor: color,
            backgroundColor: color,
            borderWidth: 2,
            pointRadius: 5,
            pointHoverRadius: 7,
            pointBorderColor: colors.separator,
            pointBorderWidth: 2,
            spanGaps: true,
          }
        }),
    }
    const options: ChartOptions<'line'> = {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      layout: { padding: { left: 8, right: 8 } },
      scales: {
        x: { grid: { display: false }, offset: true },
        y: { grace: '10%', ticks: { precision: 0 } },
      },
      plugins: {
        legend: { display: false }, // Die Spieler-Schalter dienen als Legende.
        tooltip: {
          itemSort: (a, b) => (b.parsed.y ?? 0) - (a.parsed.y ?? 0),
          callbacks: {
            title: (items) => {
              const games = evening.rounds[items[0]?.dataIndex ?? 0] ?? []
              return games.length === 1 ? `${items[0]?.label} · Spiel #${games[0]}` : `${items[0]?.label} · ${games.length} Bahnen`
            },
            label: (item) => ` ${item.dataset.label}: ${formatNumber(item.parsed.y)}`,
          },
          filter: (item) => item.raw !== null,
        },
      },
    }
    return { data, options }
  }, [evening, slots, colors])

  if (evening.rounds.length < 2) {
    return <p className="muted small note">An diesem Abend wurde nur ein Spiel gespielt – der Verlauf zeigt sich ab zwei Spielen.</p>
  }

  return (
    <>
      <PlayerFilter items={evening.players} name={(p) => p.name} isSelected={(p) => slots.has(p.id)} onPick={(p) => !full && toggle(p.id)}>
        {(visible) => (
          <div className="player-toggles" role="group" aria-label="Spieler auswählen">
            {visible.map((p) => {
              const slot = slots.get(p.id)
              const active = slot !== undefined
              return (
                <button
                  key={p.id}
                  type="button"
                  className="player-toggle"
                  aria-pressed={active}
                  disabled={!active && full}
                  title={!active && full ? `Höchstens ${MAX_SERIES} Spieler gleichzeitig` : undefined}
                  onClick={() => toggle(p.id)}
                >
                  <span className="player-toggle__dot" style={active ? { background: colors.series[slot] } : undefined} />
                  {p.name}
                </button>
              )
            })}
          </div>
        )}
      </PlayerFilter>
      <div className="chart-box chart-box--evening">
        {slots.size > 0 ? (
          <Line data={chart.data} options={chart.options} aria-label="Ergebnisse je Spiel des Abends" role="img" />
        ) : (
          <div className="empty">Wähle oben mindestens einen Spieler aus.</div>
        )}
      </div>
    </>
  )
}

function EveningTable({ evening, range }: { evening: Evening; range: RangeKey }) {
  return (
    <ScrollTable label="Ergebnisse des Abends">
      <table className="table">
        <thead>
          <tr>
            <th>Platz</th>
            <th>Spieler</th>
            {evening.rounds.map((games, i) => (
              <th key={games[0]} className="num">
                {games.length === 1 ? (
                  <a href={`/games/${games[0]}`} title="Spielzettel öffnen">
                    Spiel {i + 1}
                  </a>
                ) : (
                  <span title={`${games.length} Spiele auf parallelen Bahnen`}>Spiel {i + 1}</span>
                )}
              </th>
            ))}
            <th className="num">Gesamt</th>
            <th className="num">Schnitt</th>
          </tr>
        </thead>
        <tbody>
          {evening.players.map((p) => (
            <tr key={p.id}>
              <td className="muted">{p.rank}.</td>
              <td>
                <a className="player-link" href={playerHref(p.id, range)}>
                  <strong>{p.name}</strong>
                </a>
              </td>
              {p.scores.map((s, i) => (
                <td key={i} className="num">
                  <EveningScore score={s} best={s === evening.bestPerRound[i] && evening.players.length > 1} gameId={evening.rounds[i].length > 1 ? p.gameIds[i] : null} />
                </td>
              ))}
              <td className="num">{p.total}</td>
              <td className="num">
                <strong>{formatNumber(p.average)}</strong>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="muted small note">Platz nach Schnitt des Abends · hervorgehoben: bestes Ergebnis je Spiel · – = nicht mitgespielt</p>
    </ScrollTable>
  )
}

/** Ergebnis in der Abendtabelle; bei parallelen Bahnen mit Link auf das eigene Spiel (der Spaltenkopf verlinkt dann nicht). */
function EveningScore({ score, best, gameId }: { score: number | null; best: boolean; gameId: number | null }) {
  if (score === null) return <span className="muted">–</span>
  const text = best ? <strong className="score-best">{score}</strong> : score
  return gameId === null ? text : <a href={`/games/${gameId}`} title="Spielzettel öffnen">{text}</a>
}

const numberLabel = (n: number) => (n === MAX_GAME_NUMBER ? `${n}. Spiel und später` : `${n}. Spiel`)

function GameNumberCard({ playerEvenings }: { playerEvenings: PlayerEvening[] }) {
  const [playerId, setPlayerId] = useState(ALL)

  // Nur Spieler, die an mindestens einem Abend mehrere Spiele hatten. Bei vielen die aktivsten vorn (gekürzte Auswahl).
  const choices = useMemo(() => {
    const map = new Map<number, { id: number; name: string; evenings: number }>()
    for (const p of playerEvenings) {
      const entry = map.get(p.id) ?? { id: p.id, name: p.name, evenings: 0 }
      entry.evenings++
      map.set(p.id, entry)
    }
    const list = [...map.values()]
    if (list.length < SEARCH_FROM) list.sort((a, b) => a.name.localeCompare(b.name, 'de'))
    else list.sort((a, b) => b.evenings - a.evenings)
    return [{ id: ALL, name: 'Alle Spieler', evenings: 0 }, ...list]
  }, [playerEvenings])

  const stats = useMemo(() => gameNumberEffect(playerEvenings, playerId === ALL ? null : playerId), [playerEvenings, playerId])

  return (
    <div className="card stack">
      <div className="chart-header">
        <div>
          <h2>Im Laufe des Abends</h2>
          <span className="muted small">
            Wird im ersten Spiel noch warmgespielt, lässt es später nach? Abweichung vom eigenen Schnitt desselben Abends · nur Abende mit
            mindestens zwei Spielen
          </span>
        </div>
      </div>

      <PlayerFilter
        items={choices}
        name={(p) => p.name}
        // „Alle Spieler“ bleibt immer sichtbar.
        isSelected={(p) => p.id === ALL || p.id === playerId}
        onPick={(p) => setPlayerId(p.id)}
      >
        {(visible) => (
          <div className="player-toggles" role="radiogroup" aria-label="Spieler">
            {visible.map((p) => (
              <button key={p.id} type="button" role="radio" className="player-toggle" aria-checked={p.id === playerId} onClick={() => setPlayerId(p.id)}>
                {p.name}
              </button>
            ))}
          </div>
        )}
      </PlayerFilter>

      {stats.length === 0 ? (
        <div className="empty">Noch keine Abende mit mindestens zwei Spielen.</div>
      ) : (
        <div className="evening-effect">
          <GameNumberChart stats={stats} />
          <ScrollTable label="Ergebnisse nach Spiel des Abends">
            <table className="table">
              <thead>
                <tr>
                  <th>Spiel des Abends</th>
                  <th className="num">Ergebnisse</th>
                  <th className="num">Ø Ergebnis</th>
                  <th className="num">zum Abendschnitt</th>
                </tr>
              </thead>
              <tbody>
                {stats.map((s) => (
                  <tr key={s.number}>
                    <td>{numberLabel(s.number)}</td>
                    <td className="num">{s.count}</td>
                    <td className="num">{formatNumber(s.average)}</td>
                    <td className="num">
                      <strong>{signed(s.deviation)}</strong>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="muted small note">{summarize(stats)}</p>
          </ScrollTable>
        </div>
      )}
    </div>
  )
}

function GameNumberChart({ stats }: { stats: GameNumberStat[] }) {
  const colors = useChartColors()
  const limit = Math.max(5, ...stats.map((s) => Math.ceil(Math.abs(s.deviation) + 1)))
  const data: ChartData<'bar', number[], string> = {
    labels: stats.map((s) => numberLabel(s.number)),
    datasets: [
      {
        label: 'Abweichung vom Abendschnitt',
        data: stats.map((s) => s.deviation),
        backgroundColor: stats.map((s) => // Zweipolig: über dem eigenen Abendschnitt blau, darunter rot (wie im direkten Vergleich).
          (s.deviation >= 0 ? colors.ahead : colors.behind)),
        borderRadius: 4,
        borderSkipped: false,
        maxBarThickness: 56,
      },
    ],
  }
  const options: ChartOptions<'bar'> = {
    responsive: true,
    maintainAspectRatio: false,
    scales: {
      x: { grid: { display: false } },
      y: {
        min: -limit,
        max: limit,
        ticks: { precision: 0, callback: (v) => signed(Number(v)) },
        title: { display: true, text: 'Punkte zum eigenen Abendschnitt' },
        grid: { color: (ctx) => (ctx.tick.value === 0 ? colors.zeroLine : colors.grid) },
      },
    },
    plugins: {
      legend: { display: false },
      tooltip: {
        callbacks: {
          label: (item) => ` ${signed(item.parsed.y ?? 0)} Punkte zum eigenen Abendschnitt`,
          afterLabel: (item) => {
            const s = stats[item.dataIndex]
            return [` Ø ${formatNumber(s.average)} aus ${s.count} Ergebnissen`, Number.isFinite(s.margin) ? ` Zufallsbereich: ±${formatNumber(s.margin)}` : '']
          },
        },
      },
    },
  }

  return (
    <div className="chart-box chart-box--evening">
      <Bar data={data} options={options} aria-label="Abweichung vom Abendschnitt nach Spiel des Abends" role="img" />
    </div>
  )
}

function signed(v: number): string {
  if (v === 0) return '±0'
  return `${v > 0 ? '+' : '−'}${formatNumber(Math.abs(v))}`
}

/** Ein Satz zur Einordnung: nur Abweichungen außerhalb des Zufallsbereichs gelten als echter Unterschied. */
function summarize(stats: GameNumberStat[]): string {
  const clear = stats.filter((s) => Math.abs(s.deviation) > s.margin)
  if (clear.length === 0) {
    return 'Kein deutlicher Unterschied: Die Abweichungen sind so klein, dass sie auch Zufall sein können.'
  }
  return clear
    .map((s) => `Im ${numberLabel(s.number)} ${s.deviation > 0 ? 'besser' : 'schwächer'} als im Rest des Abends (${signed(s.deviation)} Punkte).`)
    .join(' ')
}
