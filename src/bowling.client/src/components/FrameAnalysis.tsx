import { useMemo, useState } from 'react'
import { Bar, Chart } from 'react-chartjs-2'
import type { ChartData, ChartOptions } from 'chart.js'
import { combineFrameStats, summarizeFrames, type FrameSummary } from '../lib/frameStats.ts'
import { formatNumber, formatPercent } from '../lib/format.ts'
import type { PlayerFrameStats } from '../lib/types.ts'
import type { ChartPalette } from '../lib/colors.ts'
import { useChartColors } from '../lib/theme.ts'
import { SEARCH_FROM } from '../lib/playerSearch.ts'
import { PlayerFilter } from './PlayerFilter.tsx'

const ALL = 0

const FRAME_LABELS = Array.from({ length: 10 }, (_, i) => String(i + 1))
const PIN_LABELS = Array.from({ length: 11 }, (_, i) => String(i))

interface Props {
  stats: PlayerFrameStats[]
  /** Fester Spieler (Detailseite): keine Auswahl, Vergleich mit allen Spielern */
  playerId?: number
}

/** Auswertung auf Frame-Ebene: Kennzahlen, Punkte je Frame, Strike/Spare/offen je Frame und erster Wurf. */
export function FrameAnalysis({ stats, playerId }: Props) {
  const [selectedId, setSelectedId] = useState(playerId ?? ALL)
  const group = useMemo(() => combineFrameStats(stats), [stats])
  const selected = stats.find((s) => s.playerId === selectedId) ?? group
  const isGroup = selected === group
  // Auswahl: alle Spieler zuerst. Bei vielen Spielern die aktivsten vorn, denn die gekürzte Liste zeigt nur die ersten.
  const choices = useMemo(
    () => [group, ...(stats.length < SEARCH_FROM ? stats : [...stats].sort((a, b) => b.games - a.games))],
    [group, stats],
  )

  const mine = useMemo(() => summarizeFrames(selected), [selected])
  const all = useMemo(() => summarizeFrames(group), [group])
  const compare = isGroup ? null : all

  return (
    <div className="stack">
      <div className="card stack">
        <div className="chart-header">
          <div>
            <h2>Frame-Auswertung</h2>
            <span className="muted small">
              {isGroup
                ? `${formatNumber(selected.games)} Spielzettel von ${stats.length} ${stats.length === 1 ? 'Spieler' : 'Spielern'}`
                : `${formatNumber(selected.games)} ${selected.games === 1 ? 'Spiel' : 'Spiele'} · grau: Durchschnitt aller Spieler`}
            </span>
          </div>
        </div>
        {playerId === undefined && (
          <PlayerFilter
            items={choices}
            name={(s) => s.playerName}
            // „Alle Spieler“ bleibt immer sichtbar.
            isSelected={(s) => s === group || s.playerId === selected.playerId}
            onPick={(s) => setSelectedId(s.playerId)}
          >
            {(visible) => (
              <div className="player-toggles" role="radiogroup" aria-label="Spieler">
                {visible.map((s) => (
                  <button
                    key={s.playerId}
                    type="button"
                    role="radio"
                    className="player-toggle"
                    aria-checked={s.playerId === selected.playerId}
                    onClick={() => setSelectedId(s.playerId)}
                  >
                    {s.playerName}
                  </button>
                ))}
              </div>
            )}
          </PlayerFilter>
        )}
        <div className="kpi-grid">
          <Kpi label="Strike-Quote" hint="Strikes je Wurf auf volle Pins, inkl. Bonuswürfe im 10. Frame (max. 12 je Spiel)" value={formatPercent(mine.strikeRate)} compare={compare && formatPercent(compare.strikeRate)} />
          <Kpi
            label="Spare-Verwertung"
            hint="Spares je Wurf auf Restpins, inkl. 10. Frame (z. B. X 7 /)"
            value={formatPercent(mine.spareConversion)}
            compare={compare && formatPercent(compare.spareConversion)}
          />
          <Kpi label="Offene Frames" hint="Pins bleiben nach zwei Würfen stehen" value={formatPercent(mine.openRate)} compare={compare && formatPercent(compare.openRate)} />
          <Kpi
            label="Ø erster Wurf"
            hint="Umgeworfene Pins im ersten Wurf eines Frames"
            value={`${formatNumber(Math.round(mine.firstBallAverage * 10) / 10)} Pins`}
            compare={compare && `${formatNumber(Math.round(compare.firstBallAverage * 10) / 10)} Pins`}
          />
        </div>
      </div>

      <div className="chart-grid">
        <PointsPerFrameChart name={selected.playerName} mine={mine} compare={compare} />
        <OutcomeChart mine={mine} />
      </div>
      <FirstBallChart name={selected.playerName} mine={mine} compare={compare} />
    </div>
  )
}

function Kpi({ label, hint, value, compare }: { label: string; hint: string; value: string; compare: string | null }) {
  return (
    <div className="kpi" title={hint}>
      <span className="kpi__label">{label}</span>
      <span className="kpi__value">{value}</span>
      <span className="kpi__compare">{compare ? `Alle: ${compare}` : hint}</span>
    </div>
  )
}

interface ChartProps {
  name: string
  mine: FrameSummary
  compare: FrameSummary | null
}

/** Balken des Spielers plus (optional) graue Vergleichslinie für alle Spieler. */
function comparisonData(
  colors: ChartPalette,
  name: string,
  labels: string[],
  mine: number[],
  compare: number[] | null,
): ChartData<'bar' | 'line', number[], string> {
  return {
    labels,
    datasets: [
      ...(compare
        ? [
            {
              type: 'line' as const,
              label: 'Alle Spieler',
              data: compare,
              borderColor: colors.group,
              backgroundColor: colors.group,
              borderWidth: 2,
              borderDash: [5, 4],
              pointRadius: 4,
              pointHoverRadius: 6,
              pointBorderColor: colors.separator,
              pointBorderWidth: 2,
            },
          ]
        : []),
      {
        type: 'bar' as const,
        label: name,
        data: mine,
        backgroundColor: colors.series[0],
        borderRadius: 4,
        maxBarThickness: 32,
      },
    ],
  }
}

function PointsPerFrameChart({ name, mine, compare }: ChartProps) {
  const data = comparisonData(useChartColors(), name, FRAME_LABELS, mine.averagePerFrame, compare?.averagePerFrame ?? null)
  const options: ChartOptions<'bar' | 'line'> = {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    scales: {
      x: { grid: { display: false }, title: { display: true, text: 'Frame' } },
      y: { beginAtZero: true, suggestedMax: 20, ticks: { precision: 0 } },
    },
    plugins: {
      legend: { display: compare !== null, position: 'top', align: 'start', reverse: true },
      tooltip: {
        callbacks: {
          title: (items) => `Frame ${items[0]?.label}`,
          label: (item) => ` ${item.dataset.label}: ${formatNumber(Math.round((item.parsed.y ?? 0) * 10) / 10)} Punkte`,
        },
      },
    },
  }

  return (
    <div className="card stack">
      <div>
        <h2>Punkte je Frame</h2>
        <span className="muted small">Durchschnitt inkl. Bonus – wo werden Punkte liegen gelassen?</span>
      </div>
      <div className="chart-box chart-box--frames">
        <Chart type="bar" data={data} options={options} aria-label="Durchschnittliche Punkte je Frame" role="img" />
      </div>
    </div>
  )
}

function OutcomeChart({ mine }: { mine: FrameSummary }) {
  const colors = useChartColors()
  const segment = { borderColor: colors.separator, borderWidth: { top: 2 }, borderSkipped: false as const, maxBarThickness: 32 }
  const data: ChartData<'bar', number[], string> = {
    labels: FRAME_LABELS,
    datasets: [
      { label: 'Strike', data: mine.strikeShare, backgroundColor: colors.series[0], ...segment },
      { label: 'Spare', data: mine.spareShare, backgroundColor: colors.series[1], ...segment },
      { label: 'Offen', data: mine.openShare, backgroundColor: colors.open, ...segment },
    ],
  }
  const options: ChartOptions<'bar'> = {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    scales: {
      x: { stacked: true, grid: { display: false }, title: { display: true, text: 'Frame' } },
      y: { stacked: true, min: 0, max: 1, ticks: { stepSize: 0.25, callback: (v) => formatPercent(Number(v)) } },
    },
    plugins: {
      legend: { position: 'top', align: 'start' },
      tooltip: {
        callbacks: {
          title: (items) => `Frame ${items[0]?.label}`,
          label: (item) => ` ${item.dataset.label}: ${formatPercent(item.parsed.y ?? 0)}`,
        },
      },
    },
  }

  return (
    <div className="card stack">
      <div>
        <h2>Ergebnis je Frame</h2>
        <span className="muted small">Anteil Strike, Spare und offener Frames</span>
      </div>
      <div className="chart-box chart-box--frames">
        <Bar data={data} options={options} aria-label="Anteil Strike, Spare und offen je Frame" role="img" />
      </div>
    </div>
  )
}

function FirstBallChart({ name, mine, compare }: ChartProps) {
  const data = comparisonData(useChartColors(), name, PIN_LABELS, mine.firstBallShare, compare?.firstBallShare ?? null)
  const options: ChartOptions<'bar' | 'line'> = {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    scales: {
      x: { grid: { display: false }, title: { display: true, text: 'Umgeworfene Pins im ersten Wurf' } },
      y: { beginAtZero: true, ticks: { callback: (v) => formatPercent(Number(v)) } },
    },
    plugins: {
      legend: { display: compare !== null, position: 'top', align: 'start', reverse: true },
      tooltip: {
        callbacks: {
          title: (items) => (items[0]?.label === '10' ? 'Strike (10 Pins)' : `${items[0]?.label} Pins`),
          label: (item) => ` ${item.dataset.label}: ${formatPercent(item.parsed.y ?? 0)} der Frames`,
        },
      },
    },
  }

  return (
    <div className="card stack">
      <div>
        <h2>Erster Wurf</h2>
        <span className="muted small">Wie viele Pins fallen mit der ersten Kugel eines Frames?</span>
      </div>
      <div className="chart-box chart-box--frames">
        <Chart type="bar" data={data} options={options} aria-label="Verteilung des ersten Wurfs" role="img" />
      </div>
    </div>
  )
}
