import { useMemo, useState } from 'react'
import { Radar } from 'react-chartjs-2'
import type { ChartData, ChartOptions } from 'chart.js'
import { axisPosition, MIN_GAMES, PROFILE_AXES, type PlayerProfile, type ProfileValues } from '../lib/playerProfile.ts'
import { useChartColors } from '../lib/theme.ts'
import { PlayerFilter } from './PlayerFilter.tsx'
import { ScrollTable } from './ScrollTable.tsx'

/** Überlagerte Flächen sind nur mit wenigen Farben sicher unterscheidbar. */
const MAX_SELECTED = 3
const DEFAULT_SELECTED = 2

interface Props {
  players: PlayerProfile[]
  group: ProfileValues
  /** Fester Spieler (Detailseite): keine Auswahl */
  playerId?: number
}

/** Spielerprofil als Radar: bis zu drei Spieler im Vergleich zum Gruppenschnitt. */
export function PlayerRadar({ players, group, playerId }: Props) {
  // Spieler-ID → Farbplatz; ein Spieler behält seine Farbe, solange er ausgewählt ist.
  const [slots, setSlots] = useState<Map<number, number> | null>(null)
  const selection = useMemo(
    () =>
      playerId !== undefined
        ? new Map([[playerId, 0]])
        : (slots ?? new Map(players.slice(0, DEFAULT_SELECTED).map((p, i) => [p.playerId, i]))),
    [slots, players, playerId],
  )
  const selected = useMemo(() => players.filter((p) => selection.has(p.playerId)), [players, selection])
  const full = selection.size >= MAX_SELECTED
  const colors = useChartColors()

  function toggle(playerId: number) {
    const next = new Map(selection)
    if (next.has(playerId)) {
      next.delete(playerId)
    } else {
      const used = new Set(next.values())
      const free = Array.from({ length: MAX_SELECTED }, (_, i) => i).find((i) => !used.has(i))
      if (free === undefined) return
      next.set(playerId, free)
    }
    setSlots(next)
  }

  const chart = useMemo(() => {
    const series = [
      { label: 'Gruppenschnitt', values: group, color: colors.group, isGroup: true },
      ...selected.map((p) => ({ label: p.playerName, values: p.values, color: colors.series[selection.get(p.playerId)!], isGroup: false })),
    ]

    const data: ChartData<'radar', number[], string> = {
      labels: PROFILE_AXES.map((a) => a.label),
      datasets: series.map((s) => ({
        label: s.label,
        data: PROFILE_AXES.map((a) => axisPosition(a, s.values[a.key])),
        borderColor: s.color,
        backgroundColor: s.isGroup ? 'transparent' : `${s.color}26`,
        borderWidth: 2,
        borderDash: s.isGroup ? [5, 4] : [],
        fill: !s.isGroup,
        pointRadius: s.isGroup ? 0 : 3,
        pointHoverRadius: 6,
        pointBackgroundColor: s.color,
        pointBorderColor: colors.separator,
        pointBorderWidth: 1.5,
      })),
    }

    const options: ChartOptions<'radar'> = {
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        r: {
          min: 0,
          max: 100,
          ticks: { display: false, stepSize: 25 },
          grid: { color: colors.radarGrid },
          angleLines: { color: colors.radarGrid },
          pointLabels: { color: colors.labelStrong, font: { size: 13, weight: 600 } },
        },
      },
      plugins: {
        legend: { display: false }, // Spieler-Schalter und Tabellenkopf zeigen Name und Farbe.
        tooltip: {
          callbacks: {
            title: (items) => PROFILE_AXES[items[0]?.dataIndex ?? 0].hint,
            label: (item) => {
              const axis = PROFILE_AXES[item.dataIndex]
              return ` ${item.dataset.label}: ${axis.format(series[item.datasetIndex].values[axis.key])}`
            },
          },
        },
      },
    }

    return { data, options }
  }, [group, selected, selection, colors])

  return (
    <div className="card stack">
      <div className="chart-header">
        <div>
          <h2>Spielerprofil</h2>
          <span className="muted small">
            Stärken und Schwächen im Vergleich · grau gestrichelt: Gruppenschnitt · außen = besser
          </span>
        </div>
      </div>

      {playerId === undefined && (
      <PlayerFilter items={players} name={(p) => p.playerName} isSelected={(p) => selection.has(p.playerId)} onPick={(p) => !full && toggle(p.playerId)}>
        {(visible) => (
          <div className="player-toggles" role="group" aria-label="Spieler auswählen (höchstens drei)">
            {visible.map((p) => {
              const slot = selection.get(p.playerId)
              const active = slot !== undefined
              return (
                <button
                  key={p.playerId}
                  type="button"
                  className="player-toggle"
                  aria-pressed={active}
                  disabled={!active && full}
                  title={!active && full ? `Höchstens ${MAX_SELECTED} Spieler gleichzeitig` : undefined}
                  onClick={() => toggle(p.playerId)}
                >
                  <span className="player-toggle__dot" style={active ? { background: colors.series[slot] } : undefined} />
                  {p.playerName}
                </button>
              )
            })}
          </div>
        )}
      </PlayerFilter>
      )}

      <div className="radar-layout">
        <div className="chart-box chart-box--radar">
          <Radar data={chart.data} options={chart.options} aria-label="Spielerprofil als Radar-Diagramm" role="img" />
        </div>

        <ScrollTable label="Spielerprofil als Tabelle">
          <table className="table">
            <thead>
              <tr>
                <th>
                  <span className="visually-hidden">Kennzahl</span>
                </th>
                {selected.map((p) => (
                  <th key={p.playerId} className="num">
                    <span className="team-name">
                      <span className="team-name__dot" style={{ background: colors.series[selection.get(p.playerId)!] }} />
                      {p.playerName}
                    </span>
                  </th>
                ))}
                <th className="num muted">Gruppe</th>
              </tr>
            </thead>
            <tbody>
              {PROFILE_AXES.map((axis) => (
                <tr key={axis.key}>
                  <td title={axis.hint}>{axis.label}</td>
                  {selected.map((p) => (
                    <td key={p.playerId} className="num">
                      {axis.format(p.values[axis.key])}
                    </td>
                  ))}
                  <td className="num muted">{axis.format(group[axis.key])}</td>
                </tr>
              ))}
              <tr>
                <td className="muted">Spiele</td>
                {selected.map((p) => (
                  <td key={p.playerId} className="num muted">
                    {p.games}
                  </td>
                ))}
                <td />
              </tr>
            </tbody>
          </table>
          <p className="muted small note radar-note">
            Skala je Achse: {PROFILE_AXES.map((a) => `${a.label} ${a.invert ? `${a.format(a.max)} → ${a.format(a.min)}` : `${a.format(a.min)} → ${a.format(a.max)}`}`).join(' · ')}.
            Nur Spieler mit mindestens {MIN_GAMES} abgeschlossenen Spielen.
          </p>
        </ScrollTable>
      </div>
    </div>
  )
}
