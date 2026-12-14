import { useMemo } from 'react'
import { Line } from 'react-chartjs-2'
import type { ChartData, ChartOptions } from 'chart.js'
import { formatShortDate, movingAverage, SERIES_COLORS } from '../lib/charts.ts'
import { formatDate, formatNumber } from '../lib/format.ts'
import type { PlayerGame } from '../lib/playerDetail.ts'
import { navigate } from '../lib/router.ts'
import { CHART } from '../lib/colors.ts'

const AVERAGE_WINDOW = 5
const PLAYER_COLOR = SERIES_COLORS[0]
const GROUP_COLOR = CHART.group

interface Props {
  games: PlayerGame[]
  /** Schnitt aller Spieler im Zeitraum, als Bezugslinie */
  groupAverage: number | null
}

/** Formkurve eines Spielers: Einzelergebnisse, gleitender Schnitt und Schnitt aller Spieler. */
export function PlayerFormChart({ games, groupAverage }: Props) {
  const chart = useMemo(() => {
    const scores = games.map((g) => g.score)
    const data: ChartData<'line', (number | null)[], string> = {
      labels: games.map((g) => formatShortDate(g.playedOn)),
      datasets: [
        {
          label: 'Einzelspiele',
          data: scores,
          showLine: false,
          borderColor: CHART.separator,
          backgroundColor: PLAYER_COLOR,
          pointRadius: 4,
          pointHoverRadius: 7,
          pointBorderWidth: 1.5,
          order: 1,
        },
        {
          label: `Schnitt der letzten ${AVERAGE_WINDOW} Spiele`,
          data: movingAverage(scores, AVERAGE_WINDOW),
          borderColor: PLAYER_COLOR,
          backgroundColor: PLAYER_COLOR,
          borderWidth: 2.5,
          pointRadius: 0,
          pointHoverRadius: 5,
          tension: 0.3,
          order: 2,
        },
        ...(groupAverage === null
          ? []
          : [
              {
                label: 'Schnitt aller Spieler',
                data: games.map(() => groupAverage),
                borderColor: GROUP_COLOR,
                backgroundColor: GROUP_COLOR,
                borderWidth: 2,
                borderDash: [5, 4],
                pointRadius: 0,
                pointHoverRadius: 0,
                order: 3,
              },
            ]),
      ],
    }

    const options: ChartOptions<'line'> = {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      onClick: (_, elements) => {
        const game = elements.length > 0 ? games[elements[0].index] : undefined
        if (game) navigate(`/games/${game.gameId}`)
      },
      onHover: (event, elements) => {
        const target = event.native?.target as HTMLElement | undefined
        if (target) target.style.cursor = elements.length > 0 ? 'pointer' : 'default'
      },
      scales: {
        x: { grid: { display: false }, ticks: { autoSkip: true, maxRotation: 0 } },
        y: { grace: '5%', ticks: { precision: 0 } },
      },
      plugins: {
        legend: { position: 'top', align: 'start' },
        tooltip: {
          callbacks: {
            title: (items) => {
              const game = games[items[0]?.dataIndex ?? -1]
              return game ? `${formatDate(game.playedOn)} · Spiel #${game.gameId}` : ''
            },
            label: (item) => ` ${item.dataset.label}: ${formatNumber(item.parsed.y)}`,
            footer: (items) => {
              const game = games[items[0]?.dataIndex ?? -1]
              return game && game.participants > 1 ? `Platz ${game.rank} von ${game.participants}` : ''
            },
          },
        },
      },
    }

    return { data, options }
  }, [games, groupAverage])

  return (
    <div className="card stack">
      <div className="chart-header">
        <div>
          <h2>Formkurve</h2>
          <span className="muted small">Ergebnis je Spiel · Klick auf einen Punkt öffnet den Spielzettel</span>
        </div>
      </div>
      <div className="chart-box chart-box--trend">
        <Line data={chart.data} options={chart.options} aria-label="Formkurve des Spielers" role="img" />
      </div>
    </div>
  )
}
