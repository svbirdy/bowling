import { useMemo, useState } from 'react'
import { Bar } from 'react-chartjs-2'
import type { ChartData, ChartOptions } from 'chart.js'
import type { DateRange, RangeKey } from '../lib/dateRange.ts'
import { formatNumber } from '../lib/format.ts'
import { DEFAULT_HANDICAP, handicapAverage, handicapFor, handicapStandings, type HandicapRow, type HandicapSettings } from '../lib/handicap.ts'
import { playerHref } from '../lib/router.ts'
import type { ScoreHistoryEntry } from '../lib/types.ts'
import { useHandicapSettings } from '../lib/useHandicapSettings.ts'
import { useChartColors } from '../lib/theme.ts'
import { PlayerFilter } from './PlayerFilter.tsx'
import { ScrollTable } from './ScrollTable.tsx'

/** So viele Spieler zeigen Diagramm und Tabelle, bis man alle anfordert bzw. sucht */
const MAX_CHART_ROWS = 20
const TABLE_ROWS = 25

const BASE_OPTIONS = Array.from({ length: 11 }, (_, i) => 150 + i * 10)
const PERCENT_OPTIONS = [50, 60, 70, 80, 90, 100]
const MIN_GAMES_OPTIONS = Array.from({ length: 10 }, (_, i) => i + 1)

interface Props {
  /** alle abgeschlossenen Spiele (das Handicap braucht die Spiele vor dem Zeitraum) */
  history: ScoreHistoryEntry[]
  range: DateRange
  rangeKey: RangeKey
  isFiltered: boolean
}

/** Handicap-Wertung: Einstellungen, Vergleich mit/ohne Handicap und Handicap für den nächsten Abend. */
export function HandicapView({ history, range, rangeKey, isFiltered }: Props) {
  const [settings, setSettings] = useHandicapSettings()
  const rows = useMemo(() => handicapStandings(history, range, settings), [history, range, settings])
  const rated = rows.filter((r) => r.handicapAverage !== null)

  return (
    <div className="stack">
      <SettingsCard settings={settings} onChange={setSettings} />

      {rows.length === 0 ? (
        <div className="empty">{isFiltered ? 'Keine abgeschlossenen Spiele im gewählten Zeitraum.' : 'Noch keine abgeschlossenen Spiele.'}</div>
      ) : (
        <>
          {rated.length > 0 && <HandicapChart rows={rated} base={settings.base} />}
          <StandingsTable rows={rows} settings={settings} rangeKey={rangeKey} />
        </>
      )}
    </div>
  )
}

function SettingsCard({ settings, onChange }: { settings: HandicapSettings; onChange: (s: HandicapSettings) => void }) {
  const example = 143.8
  const isDefault =
    settings.base === DEFAULT_HANDICAP.base && settings.percent === DEFAULT_HANDICAP.percent && settings.minGames === DEFAULT_HANDICAP.minGames

  const options = (key: keyof HandicapSettings, values: number[], format: (v: number) => string) => (
    <select value={settings[key]} onChange={(e) => onChange({ ...settings, [key]: Number(e.target.value) })}>
      {/* Ein gespeicherter Wert außerhalb der Liste bleibt wählbar. */}
      {[...new Set([...values, settings[key]])].sort((a, b) => a - b).map((v) => (
        <option key={v} value={v}>
          {format(v)}
        </option>
      ))}
    </select>
  )

  return (
    <div className="card stack">
      <div>
        <h2>Handicap</h2>
        <span className="muted small">
          Gleicht Unterschiede in der Spielstärke aus: Schwächere bekommen Pins gutgeschrieben, damit alle um den Sieg mitspielen.
        </span>
      </div>
      <div className="handicap-settings">
        <label>
          <span>Basis</span>
          {options('base', BASE_OPTIONS, (v) => `${v} Pins`)}
        </label>
        <label>
          <span>Prozentsatz</span>
          {options('percent', PERCENT_OPTIONS, (v) => `${v} %`)}
        </label>
        <label>
          <span>Mindestspiele</span>
          {options('minGames', MIN_GAMES_OPTIONS, (v) => String(v))}
        </label>
        {!isDefault && (
          <button type="button" className="button button--ghost" onClick={() => onChange(DEFAULT_HANDICAP)}>
            Zurücksetzen
          </button>
        )}
      </div>
      <p className="muted small note">
        Handicap = (Basis − Schnitt) × Prozentsatz, nie negativ. Wie im offiziellen Regelwerk (USBC) werden Nachkommastellen abgeschnitten,
        nicht gerundet – beim Schnitt und beim Ergebnis. Beispiel: Schnitt {formatNumber(example)} → ({settings.base} −{' '}
        {handicapAverage(example)}) × {settings.percent} % = <strong>{handicapFor(example, settings)} Pins</strong> pro Spiel. Grundlage ist der Schnitt aller Spiele{' '}
        <em>vor</em> dem jeweiligen Abend; gewertet wird erst ab {settings.minGames} {settings.minGames === 1 ? 'früheren Spiel' : 'früheren Spielen'}.
        Die Einstellung wird in diesem Browser gespeichert.
      </p>
    </div>
  )
}

function HandicapChart({ rows: all, base }: { rows: HandicapRow[]; base: number }) {
  const colors = useChartColors()
  const [showAll, setShowAll] = useState(false)
  const spread = (values: number[]) => values.reduce((a, b) => Math.max(a, b)) - values.reduce((a, b) => Math.min(a, b))
  const scratchSpread = spread(all.map((r) => r.ratedScratchAverage!))
  const handicapSpread = spread(all.map((r) => r.handicapAverage!))
  // Bei vielen Spielern zunächst nur die vorderen Plätze, sonst wird das Diagramm mehrere Bildschirme hoch.
  const rows = showAll ? all : all.slice(0, MAX_CHART_ROWS)

  const data: ChartData<'bar', number[], string> = {
    labels: rows.map((r) => r.playerName),
    datasets: [
      {
        label: 'Schnitt ohne Handicap',
        data: rows.map((r) => r.ratedScratchAverage!),
        backgroundColor: colors.series[0],
        borderColor: colors.separator,
        borderWidth: { right: 2 },
        borderSkipped: false,
        borderRadius: { topLeft: 4, bottomLeft: 4 },
        maxBarThickness: 22,
      },
      {
        label: 'Ø Handicap',
        data: rows.map((r) => r.averageHandicap!),
        backgroundColor: colors.series[3],
        borderRadius: { topRight: 4, bottomRight: 4 },
        borderSkipped: false,
        maxBarThickness: 22,
      },
    ],
  }
  const options: ChartOptions<'bar'> = {
    indexAxis: 'y',
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    scales: {
      x: { stacked: true, beginAtZero: true, suggestedMax: base + 20, title: { display: true, text: 'Punkte' } },
      y: { stacked: true, grid: { display: false } },
    },
    plugins: {
      legend: { position: 'top', align: 'start' },
      tooltip: {
        callbacks: {
          label: (item) => ` ${item.dataset.label}: ${formatNumber(item.parsed.x)}`,
          footer: (items) => {
            const r = rows[items[0]?.dataIndex ?? 0]
            return `Schnitt mit Handicap: ${formatNumber(r.handicapAverage)} (${r.rated} ${r.rated === 1 ? 'Spiel' : 'Spiele'})`
          },
        },
      },
    },
  }

  return (
    <div className="card stack">
      <div className="chart-header">
        <div>
          <h2>Mit und ohne Handicap</h2>
          <span className="muted small">
            Ohne Handicap liegen die Schnitte {formatNumber(Math.round(scratchSpread * 10) / 10)} Punkte auseinander, mit Handicap nur noch{' '}
            {formatNumber(Math.round(handicapSpread * 10) / 10)} · nur gewertete Spiele
            {rows.length < all.length && ` · die ersten ${rows.length} von ${all.length} Spielern`}
          </span>
        </div>
        {all.length > MAX_CHART_ROWS && (
          <button type="button" className="button button--small" aria-expanded={showAll} onClick={() => setShowAll(!showAll)}>
            {showAll ? `Nur die ersten ${MAX_CHART_ROWS}` : `Alle ${all.length} anzeigen`}
          </button>
        )}
      </div>
      <div className="chart-box" style={{ height: `${Math.max(180, rows.length * 34 + 70)}px` }}>
        <Bar data={data} options={options} aria-label="Schnitt ohne Handicap plus durchschnittliches Handicap je Spieler" role="img" />
      </div>
    </div>
  )
}

function StandingsTable({ rows: all, settings, rangeKey }: { rows: HandicapRow[]; settings: HandicapSettings; rangeKey: RangeKey }) {
  // Gewertete Spieler stehen vorne (siehe handicapStandings), daher ist der Platz die Stelle in der ganzen Liste.
  const places = useMemo(() => new Map(all.map((r, i) => [r.playerId, i + 1])), [all])
  return (
    <PlayerFilter items={all} name={(r) => r.playerName} limit={TABLE_ROWS} barInside>
      {(rows, bar) => (
        <ScrollTable className="card" label="Handicap-Wertung">
          <div className="table-caption">
            <h2>Handicap-Wertung</h2>
            <span className="muted small">Nach Schnitt mit Handicap · Schnitt und Handicap aus den gewerteten Spielen · Siege: höchstes Ergebnis mit Handicap in einem Spiel mit mindestens zwei gewerteten Spielern</span>
          </div>
          {bar}
          <table className="table">
            <thead>
              <tr>
                <th>#</th>
                <th>Spieler</th>
                <th className="num" title="Gewertete Spiele / alle Spiele im Zeitraum">
                  Spiele
                </th>
                <th className="num">Schnitt</th>
                <th className="num">Ø Handicap</th>
                <th className="num">Schnitt mit HC</th>
                <th className="num">Siege mit HC</th>
                <th className="num" title="Aus dem Schnitt aller bisherigen Spiele">
                  Handicap nächster Abend
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const rated = r.handicapAverage !== null
                return (
                  <tr key={r.playerId}>
                    <td className="muted">{rated ? places.get(r.playerId) : '–'}</td>
                    <td>
                      <a className="player-link" href={playerHref(r.playerId, rangeKey)}>
                        <strong>{r.playerName}</strong>
                      </a>
                    </td>
                    <td className="num">
                      {r.rated}
                      <span className="muted small"> / {r.games}</span>
                    </td>
                    <td className="num" title={rated ? `Schnitt der gewerteten Spiele; alle Spiele im Zeitraum: ${formatNumber(r.scratchAverage)}` : 'Noch keine gewerteten Spiele'}>
                      {rated ? formatNumber(r.ratedScratchAverage) : <span className="muted">{formatNumber(r.scratchAverage)}</span>}
                    </td>
                    <td className="num">{rated ? `+${formatNumber(r.averageHandicap)}` : '–'}</td>
                    <td className="num">
                      <strong>{formatNumber(r.handicapAverage)}</strong>
                    </td>
                    <td className="num">{rated ? r.wins : '–'}</td>
                    <td className="num" title={`Schnitt ${formatNumber(r.overallAverage)} aus ${r.overallGames} Spielen`}>
                      {r.nextHandicap === null ? (
                        <span className="muted small">
                          ab {settings.minGames} {settings.minGames === 1 ? 'Spiel' : 'Spielen'}
                        </span>
                      ) : (
                        <span className="handicap-pill">+{r.nextHandicap}</span>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </ScrollTable>
      )}
    </PlayerFilter>
  )
}
