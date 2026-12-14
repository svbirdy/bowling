import { useMemo } from 'react'
import { Chart } from 'react-chartjs-2'
import type { ChartData, ChartOptions } from 'chart.js'
import { formatNumber } from '../lib/format.ts'
import type { PlayerStats } from '../lib/types.ts'
import { CHART } from '../lib/colors.ts'

const RANGE_COLOR = CHART.range
const AVERAGE_COLOR = CHART.average
const ROW_HEIGHT = 36

interface Props {
  stats: PlayerStats[]
}

/**
 * Spielervergleich: je Spieler ein schwebender Balken vom schwächsten bis zum besten Spiel,
 * dazu eine Markierung für den Schnitt. Sortiert nach Schnitt.
 */
export function PlayerComparisonChart({ stats }: Props) {
  const rows = useMemo(
    () =>
      stats
        .filter((s) => s.gamesCompleted > 0 && s.average !== null && s.best !== null && s.worst !== null)
        .sort((a, b) => b.average! - a.average!),
    [stats],
  )

  const chart = useMemo(() => {
    const data: ChartData<'bar' | 'line', unknown[], string> = {
      labels: rows.map((s) => s.playerName),
      datasets: [
        {
          type: 'line',
          label: 'Schnitt',
          data: rows.map((s) => ({ x: s.average!, y: s.playerName })),
          showLine: false,
          pointStyle: 'line',
          pointRotation: 90,
          pointRadius: 11,
          pointHoverRadius: 13,
          borderWidth: 3,
          pointHoverBorderWidth: 4,
          borderColor: AVERAGE_COLOR,
          backgroundColor: AVERAGE_COLOR,
        },
        {
          type: 'bar',
          label: 'Spanne schwächstes – bestes Spiel',
          data: rows.map((s) => [s.worst!, s.best!]),
          backgroundColor: RANGE_COLOR,
          hoverBackgroundColor: CHART.rangeHover,
          borderRadius: 4,
          borderSkipped: false,
          barThickness: 16,
        },
      ],
    }

    const options: ChartOptions<'bar' | 'line'> = {
      indexAxis: 'y',
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', axis: 'y', intersect: false },
      scales: {
        // Spannen brauchen keine Null-Basis: Achse knapp unter dem schwächsten Spiel beginnen lassen.
        x: { min: Math.max(0, Math.floor(Math.min(...rows.map((s) => s.worst!)) / 10) * 10 - 10), ticks: { precision: 0 } },
        y: { grid: { display: false }, ticks: { color: CHART.labelStrong, font: { weight: 600 } } },
      },
      plugins: {
        legend: { position: 'top', align: 'start' },
        tooltip: {
          callbacks: {
            title: (items) => {
              const s = rows[items[0]?.dataIndex ?? -1]
              return s ? `${s.playerName} · ${s.gamesCompleted} ${s.gamesCompleted === 1 ? 'Spiel' : 'Spiele'}` : ''
            },
            label: (item) => {
              const s = rows[item.dataIndex]
              return item.datasetIndex === 0
                ? ` Schnitt: ${formatNumber(s.average)}`
                : ` Bestes: ${s.best}  ·  Schwächstes: ${s.worst}`
            },
          },
        },
      },
    }

    return { data, options }
  }, [rows])

  return (
    <div className="card stack">
      <div className="chart-header">
        <div>
          <h2>Spielervergleich</h2>
          <span className="muted small">Je länger der Balken, desto stärker schwanken die Ergebnisse</span>
        </div>
      </div>
      {rows.length > 0 ? (
        <div className="chart-box" style={{ height: rows.length * ROW_HEIGHT + 70 }}>
          <Chart type="bar" data={chart.data} options={chart.options} aria-label="Spielervergleich" role="img" />
        </div>
      ) : (
        <div className="empty">Noch keine abgeschlossenen Spiele.</div>
      )}
    </div>
  )
}
