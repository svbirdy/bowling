import { useMemo, useState } from 'react'
import { Line } from 'react-chartjs-2'
import type { ChartData, ChartOptions } from 'chart.js'
import { formatDate, formatNumber } from '../lib/format.ts'
import { formatShortDate, MANY_POINTS, MAX_SERIES, movingAverage } from '../lib/charts.ts'
import type { ScoreHistoryEntry } from '../lib/types.ts'
import { useChartColors } from '../lib/theme.ts'
import { PlayerFilter } from './PlayerFilter.tsx'

const AVERAGE_WINDOW = 5
const DEFAULT_SELECTION = 4

type Mode = 'scores' | 'average'

interface Props {
  history: ScoreHistoryEntry[]
}

/** Formkurve: Ergebnisse je Spiel über die Zeit, eine Linie pro ausgewähltem Spieler. */
export function ScoreTrendChart({ history }: Props) {
  // Spieler, nach Anzahl Spiele absteigend (für Auswahlleiste und Vorauswahl).
  const players = useMemo(() => {
    const counts = new Map<number, { id: number; name: string; games: number }>()
    for (const e of history) {
      const p = counts.get(e.playerId) ?? { id: e.playerId, name: e.playerName, games: 0 }
      p.games++
      counts.set(e.playerId, p)
    }
    return [...counts.values()].sort((a, b) => b.games - a.games || a.name.localeCompare(b.name, 'de'))
  }, [history])

  // Spieler-ID → Farbplatz. Ein Spieler behält seinen Platz, solange er ausgewählt ist.
  const [slots, setSlots] = useState<Map<number, number> | null>(null)
  // Über Jahre hinweg sind Einzelspiele nur noch eine Punktwolke: dann mit dem gleitenden Schnitt beginnen.
  const [mode, setMode] = useState<Mode>(() => (new Set(history.map((e) => e.gameId)).size > MANY_POINTS * 2 ? 'average' : 'scores'))
  const colors = useChartColors()
  const selection = useMemo(
    () => slots ?? new Map(players.slice(0, DEFAULT_SELECTION).map((p, i) => [p.id, i])),
    [slots, players],
  )

  function toggle(playerId: number) {
    const next = new Map(selection)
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
    // Nur Spiele, an denen mindestens ein ausgewählter Spieler teilgenommen hat.
    const relevant = history.filter((e) => selection.has(e.playerId))
    const games: { id: number; playedOn: string }[] = []
    const gameIndex = new Map<number, number>()
    for (const e of relevant) {
      if (!gameIndex.has(e.gameId)) {
        gameIndex.set(e.gameId, games.length)
        games.push({ id: e.gameId, playedOn: e.playedOn })
      }
    }

    const datasets = players
      .filter((p) => selection.has(p.id))
      .map((p) => {
        const own = relevant.filter((e) => e.playerId === p.id)
        const values = mode === 'average' ? movingAverage(own.map((e) => e.score), AVERAGE_WINDOW) : own.map((e) => e.score)
        const data: (number | null)[] = games.map(() => null)
        own.forEach((e, i) => (data[gameIndex.get(e.gameId)!] = values[i]))
        const color = colors.series[selection.get(p.id)!]
        return {
          label: p.name,
          data,
          borderColor: color,
          backgroundColor: color,
          borderWidth: 2,
          pointRadius: mode === 'average' || games.length > MANY_POINTS ? 0 : 4,
          pointHoverRadius: 6,
          pointBorderColor: colors.separator,
          pointBorderWidth: 2,
          tension: mode === 'average' ? 0.3 : 0,
          spanGaps: true,
        }
      })

    const data: ChartData<'line', (number | null)[], string> = {
      labels: games.map((g) => formatShortDate(g.playedOn)),
      datasets,
    }

    const options: ChartOptions<'line'> = {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      scales: {
        x: { grid: { display: false }, ticks: { autoSkip: true, maxRotation: 0 } },
        y: { grace: '5%', ticks: { precision: 0 } },
      },
      plugins: {
        legend: { display: false }, // Die Spieler-Schalter oben dienen als Legende.
        tooltip: {
          itemSort: (a, b) => (b.parsed.y ?? 0) - (a.parsed.y ?? 0),
          callbacks: {
            title: (items) => {
              const game = games[items[0]?.dataIndex ?? -1]
              return game ? `${formatDate(game.playedOn)} · Spiel #${game.id}` : ''
            },
            label: (item) => ` ${item.dataset.label}: ${formatNumber(item.parsed.y)}`,
          },
          // Spieler, die in diesem Spiel nicht dabei waren, ausblenden.
          filter: (item) => item.raw !== null,
        },
      },
    }

    return { data, options }
  }, [history, players, selection, mode, colors])

  const full = selection.size >= MAX_SERIES

  return (
    <div className="card stack">
      <div className="chart-header">
        <div>
          <h2>Formkurve</h2>
          <span className="muted small">
            {mode === 'average' ? `Schnitt über die jeweils letzten ${AVERAGE_WINDOW} Spiele` : 'Ergebnis je Spiel'}
          </span>
        </div>
        <div className="segmented" role="group" aria-label="Darstellung">
          <button type="button" aria-pressed={mode === 'scores'} onClick={() => setMode('scores')}>
            Einzelspiele
          </button>
          <button type="button" aria-pressed={mode === 'average'} onClick={() => setMode('average')}>
            Gleitender Schnitt
          </button>
        </div>
      </div>

      <PlayerFilter items={players} name={(p) => p.name} isSelected={(p) => selection.has(p.id)} onPick={(p) => !full && toggle(p.id)}>
        {(visible) => (
          <div className="player-toggles" role="group" aria-label="Spieler auswählen">
            {visible.map((p) => {
              const slot = selection.get(p.id)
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

      <div className="chart-box chart-box--trend">
        {selection.size > 0 ? (
          <Line data={chart.data} options={chart.options} aria-label="Formkurve der ausgewählten Spieler" role="img" />
        ) : (
          <div className="empty">Wähle oben mindestens einen Spieler aus.</div>
        )}
      </div>
    </div>
  )
}
