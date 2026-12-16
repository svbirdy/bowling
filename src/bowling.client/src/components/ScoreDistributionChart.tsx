import { useMemo, useState } from 'react'
import { Chart } from 'react-chartjs-2'
import type { ChartData, ChartOptions } from 'chart.js'
import { formatNumber, formatPercent } from '../lib/format.ts'
import type { ScoreHistoryEntry } from '../lib/types.ts'
import { useChartColors } from '../lib/theme.ts'
import { SEARCH_FROM } from '../lib/playerSearch.ts'
import { PlayerFilter } from './PlayerFilter.tsx'

const BIN_WIDTH = 10
const ALL = 0

interface Props {
  history: ScoreHistoryEntry[]
}

interface Summary {
  games: number
  average: number
  median: number
  /** Anzahl Spiele je Klasse */
  counts: number[]
}

function summarize(scores: number[], firstBin: number, bins: number): Summary {
  const counts = new Array<number>(bins).fill(0)
  for (const s of scores) counts[Math.min(bins - 1, Math.floor((s - firstBin) / BIN_WIDTH))]++
  const sorted = [...scores].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return {
    games: scores.length,
    average: scores.reduce((a, b) => a + b, 0) / Math.max(1, scores.length),
    median: sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2,
    counts,
  }
}

/** Histogramm der Ergebnisse in 10-Punkte-Klassen; für einen Spieler mit der Verteilung aller Spieler als Vergleich. */
export function ScoreDistributionChart({ history }: Props) {
  const [selectedId, setSelectedId] = useState(ALL)
  const colors = useChartColors()

  const players = useMemo(() => {
    const names = new Map<number, { id: number; name: string; games: number }>()
    for (const e of history) {
      const p = names.get(e.playerId) ?? { id: e.playerId, name: e.playerName, games: 0 }
      p.games++
      names.set(e.playerId, p)
    }
    // Bei vielen Spielern die aktivsten vorn: Die gekürzte Auswahl zeigt nur die ersten.
    const list = [...names.values()]
    return list.length < SEARCH_FROM ? list.sort((a, b) => a.name.localeCompare(b.name, 'de')) : list.sort((a, b) => b.games - a.games)
  }, [history])

  // Klassen über alle Ergebnisse, damit Spieler und Gruppe dieselbe Einteilung haben.
  const bins = useMemo(() => {
    const scores = history.map((e) => e.score)
    // reduce statt Math.min(...scores): Bei Zehntausenden Ergebnissen wären das zu viele Argumente.
    const first = Math.floor(scores.reduce((a, b) => Math.min(a, b)) / BIN_WIDTH) * BIN_WIDTH
    const last = Math.floor(scores.reduce((a, b) => Math.max(a, b)) / BIN_WIDTH) * BIN_WIDTH
    return { first, count: (last - first) / BIN_WIDTH + 1 }
  }, [history])

  const choices = useMemo(() => [{ id: ALL, name: 'Alle Spieler', games: history.length }, ...players], [players, history])
  const group = useMemo(() => summarize(history.map((e) => e.score), bins.first, bins.count), [history, bins])
  const selectedPlayer = players.find((p) => p.id === selectedId)
  const mine = useMemo(
    () => (selectedPlayer ? summarize(history.filter((e) => e.playerId === selectedPlayer.id).map((e) => e.score), bins.first, bins.count) : group),
    [history, bins, group, selectedPlayer],
  )
  const name = selectedPlayer?.name ?? 'Alle Spieler'
  const compare = selectedPlayer ? group : null

  const labels = Array.from({ length: bins.count }, (_, i) => `${bins.first + i * BIN_WIDTH}–${bins.first + i * BIN_WIDTH + BIN_WIDTH - 1}`)
  const share = (s: Summary) => s.counts.map((c) => c / Math.max(1, s.games))
  // Häufigste Klasse(n); bei Gleichstand bis zu zwei nennen.
  const max = Math.max(...mine.counts)
  const peaks = labels.filter((_, i) => mine.counts[i] === max)
  const peakText = peaks.length <= 2 ? peaks.join(' und ') : `${peaks[0]} u. a.`

  const data: ChartData<'bar' | 'line', number[], string> = {
    labels,
    datasets: [
      ...(compare
        ? [
            {
              type: 'line' as const,
              label: 'Alle Spieler',
              data: share(compare),
              borderColor: colors.group,
              backgroundColor: colors.group,
              borderWidth: 2,
              borderDash: [5, 4],
              pointRadius: 3,
              pointHoverRadius: 5,
              pointBorderColor: colors.separator,
              pointBorderWidth: 1.5,
              tension: 0.3,
            },
          ]
        : []),
      {
        type: 'bar' as const,
        label: name,
        data: share(mine),
        backgroundColor: colors.series[0],
        borderRadius: { topLeft: 4, topRight: 4 },
        borderSkipped: 'bottom',
        // Säulen fast lückenlos (Histogramm), mit schmaler Trennfuge.
        barPercentage: 1,
        categoryPercentage: 0.94,
      },
    ],
  }

  const options: ChartOptions<'bar' | 'line'> = {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    scales: {
      x: { grid: { display: false }, title: { display: true, text: 'Punkte' }, ticks: { autoSkip: true, maxRotation: 0 } },
      y: { beginAtZero: true, ticks: { callback: (v) => formatPercent(Number(v)) } },
    },
    plugins: {
      legend: { display: compare !== null, position: 'top', align: 'start', reverse: true },
      tooltip: {
        callbacks: {
          title: (items) => `${items[0]?.label} Punkte`,
          label: (item) => {
            const s = item.dataset.type === 'line' ? compare! : mine
            const count = s.counts[item.dataIndex]
            return ` ${item.dataset.label}: ${count} ${count === 1 ? 'Spiel' : 'Spiele'} (${formatPercent(item.parsed.y ?? 0)})`
          },
        },
      },
    },
  }

  return (
    <div className="card stack">
      <div className="chart-header">
        <div>
          <h2>Verteilung der Ergebnisse</h2>
          <span className="muted small">
            {formatNumber(mine.games)} {mine.games === 1 ? 'Spiel' : 'Spiele'} · Schnitt {formatNumber(Math.round(mine.average * 10) / 10)} · Median{' '}
            {formatNumber(mine.median)} · am häufigsten {peakText}
            {compare && ' · grau: alle Spieler'}
          </span>
        </div>
      </div>
      <PlayerFilter
        items={choices}
        name={(p) => p.name}
        // „Alle Spieler“ bleibt immer sichtbar.
        isSelected={(p) => p.id === ALL || p.id === selectedId}
        onPick={(p) => setSelectedId(p.id)}
      >
        {(visible) => (
          <div className="player-toggles" role="radiogroup" aria-label="Spieler">
            {visible.map((p) => (
              <button key={p.id} type="button" role="radio" className="player-toggle" aria-checked={p.id === selectedId} onClick={() => setSelectedId(p.id)}>
                {p.name}
              </button>
            ))}
          </div>
        )}
      </PlayerFilter>
      <div className="chart-box chart-box--frames">
        <Chart type="bar" data={data} options={options} aria-label={`Verteilung der Ergebnisse: ${name}`} role="img" />
      </div>
    </div>
  )
}
