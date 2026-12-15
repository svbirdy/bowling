import { useMemo } from 'react'
import { Chart, Line } from 'react-chartjs-2'
import type { ChartData, ChartOptions, Plugin } from 'chart.js'
import { formatDate, formatNumber, formatPercent } from '../lib/format.ts'
import { formatShortDate } from '../lib/charts.ts'
import type { TeamStats } from '../lib/types.ts'
import { CHART_THEMES } from '../lib/colors.ts'
import { currentTheme, useChartColors } from '../lib/theme.ts'
import { ScrollTable } from './ScrollTable.tsx'

const ROW_HEIGHT = 60

interface Props {
  teams: TeamStats[]
}

/** Teamvergleich: Teamschnitt mit Einzelschnitten der Mitglieder, Verlauf je Spieltag und Tabelle mit Duellen. */
export function TeamComparison({ teams }: Props) {
  const active = useMemo(() => teams.filter((t) => t.gamesCompleted > 0), [teams])
  const palette = useChartColors()

  // Farbe folgt dem Team (nach ID), nicht dem Rang – so bleibt sie stabil, wenn sich die Reihenfolge ändert.
  const colors = useMemo(() => {
    const byId = [...teams].sort((a, b) => a.teamId - b.teamId)
    return new Map(byId.map((t, i) => [t.teamId, palette.series[i] ?? palette.group]))
  }, [teams, palette])

  return (
    <div className="stack">
      {active.length > 0 ? (
        <>
          <TeamAverageChart teams={active} colors={colors} />
          <TeamTrendChart teams={active} colors={colors} />
        </>
      ) : (
        <div className="empty">Noch keine abgeschlossenen Spiele von Spielern mit Team.</div>
      )}
      <TeamTable teams={teams} colors={colors} />
    </div>
  )
}

function TeamAverageChart({ teams, colors }: { teams: TeamStats[]; colors: Map<number, string> }) {
  const palette = useChartColors()
  const chart = useMemo(() => {
    const labels = teams.map((t) => t.teamName)
    const members = teams.flatMap((t) =>
      t.members.filter((m) => m.average !== null).map((m) => ({ x: m.average!, y: t.teamName, name: m.playerName, games: m.gamesCompleted })),
    )

    const data: ChartData<'bar' | 'line', unknown[], string> = {
      labels,
      datasets: [
        {
          type: 'line',
          label: 'Schnitt einzelner Spieler',
          data: members,
          showLine: false,
          pointRadius: 5,
          pointHoverRadius: 7,
          pointBorderColor: palette.separator,
          pointBorderWidth: 2,
          borderColor: palette.average,
          backgroundColor: palette.average,
        },
        {
          type: 'bar',
          label: 'Teamschnitt',
          data: teams.map((t) => t.average),
          // Teamfarbe aufgehellt, damit die Mitglieder-Punkte darauf lesbar bleiben.
          backgroundColor: teams.map((t) => `${colors.get(t.teamId)}80`),
          hoverBackgroundColor: teams.map((t) => colors.get(t.teamId)!),
          borderRadius: 4,
          barThickness: 22,
        },
      ],
    }

    const options: ChartOptions<'bar' | 'line'> = {
      indexAxis: 'y',
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'nearest', intersect: true },
      scales: {
        x: { beginAtZero: true, ticks: { precision: 0 } },
        y: { grid: { display: false }, ticks: { color: palette.labelStrong, font: { weight: 600 } } },
      },
      plugins: {
        legend: { display: false }, // Untertitel erklärt Balken und Punkte; Namen stehen an den Punkten.
        tooltip: {
          callbacks: {
            title: (items) => {
              const item = items[0]
              if (!item) return ''
              if (item.datasetIndex === 0) return (item.raw as (typeof members)[number]).name
              return item.label
            },
            label: (item) => {
              if (item.datasetIndex === 0) {
                const m = item.raw as (typeof members)[number]
                return ` Schnitt ${formatNumber(m.x)} aus ${m.games} ${m.games === 1 ? 'Spiel' : 'Spielen'} (${item.label})`
              }
              const t = teams[item.dataIndex]
              return ` Teamschnitt ${formatNumber(t.average)} aus ${t.gamesCompleted} Spielzetteln`
            },
          },
        },
      },
    }

    return { data, options }
  }, [teams, colors, palette])

  return (
    <div className="card stack">
      <div className="chart-header">
        <div>
          <h2>Teamschnitt</h2>
          <span className="muted small">Balken: Schnitt aller Spielzettel des Teams · Punkte: Schnitt der einzelnen Mitglieder</span>
        </div>
      </div>
      <div className="chart-box" style={{ height: teams.length * ROW_HEIGHT + 80 }}>
        <Chart
          type="bar"
          data={chart.data}
          options={chart.options}
          plugins={[memberLabels]}
          aria-label="Teamschnitt im Vergleich"
          role="img"
        />
      </div>
    </div>
  )
}

function TeamTrendChart({ teams, colors }: { teams: TeamStats[]; colors: Map<number, string> }) {
  const palette = useChartColors()
  const chart = useMemo(() => {
    const dates = [...new Set(teams.flatMap((t) => t.history.map((h) => h.playedOn)))].sort()

    const data: ChartData<'line', (number | null)[], string> = {
      labels: dates.map(formatShortDate),
      datasets: teams.map((t) => {
        const byDate = new Map(t.history.map((h) => [h.playedOn, h.average]))
        const color = colors.get(t.teamId)!
        return {
          label: t.teamName,
          data: dates.map((d) => byDate.get(d) ?? null),
          borderColor: color,
          backgroundColor: color,
          borderWidth: 2,
          pointRadius: 4,
          pointHoverRadius: 6,
          pointBorderColor: palette.separator,
          pointBorderWidth: 2,
          spanGaps: true,
        }
      }),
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
        legend: { position: 'top', align: 'start' },
        tooltip: {
          itemSort: (a, b) => (b.parsed.y ?? 0) - (a.parsed.y ?? 0),
          filter: (item) => item.raw !== null,
          callbacks: {
            title: (items) => formatDate(dates[items[0]?.dataIndex ?? 0]),
            label: (item) => {
              const day = teams[item.datasetIndex].history.find((h) => h.playedOn === dates[item.dataIndex])
              return ` ${item.dataset.label}: ${formatNumber(item.parsed.y)}${day ? ` (${day.gamesCompleted} ${day.gamesCompleted === 1 ? 'Spiel' : 'Spiele'})` : ''}`
            },
          },
        },
      },
    }

    return { data, options }
  }, [teams, colors, palette])

  return (
    <div className="card stack">
      <div className="chart-header">
        <div>
          <h2>Verlauf</h2>
          <span className="muted small">Teamschnitt je Spieltag</span>
        </div>
      </div>
      <div className="chart-box chart-box--trend">
        <Line data={chart.data} options={chart.options} aria-label="Teamschnitt je Spieltag" role="img" />
      </div>
    </div>
  )
}

function TeamTable({ teams, colors }: { teams: TeamStats[]; colors: Map<number, string> }) {
  return (
    <ScrollTable className="card" label="Teamtabelle">
      <table className="table">
        <thead>
          <tr>
            <th>#</th>
            <th>Team</th>
            <th>Spieler</th>
            <th className="num">Spielzettel</th>
            <th className="num">Schnitt</th>
            <th className="num">Bestes Spiel</th>
            <th className="num">Strikes / Spiel</th>
            <th className="num">Spares / Spiel</th>
            <th className="num" title="Spiele, an denen mindestens ein weiteres Team teilgenommen hat">
              Duelle
            </th>
            <th className="num" title="Höherer Teamschnitt im Duell (Gleichstand zählt für alle Besten)">
              Siege
            </th>
          </tr>
        </thead>
        <tbody>
          {teams.map((t, index) => (
            <tr key={t.teamId}>
              <td className="muted">{t.gamesCompleted > 0 ? index + 1 : '–'}</td>
              <td>
                <span className="team-name">
                  <span className="team-name__dot" style={{ background: colors.get(t.teamId) }} />
                  <strong>{t.teamName}</strong>
                </span>
              </td>
              <td className="muted">{t.members.length > 0 ? t.members.map((m) => m.playerName).join(', ') : '–'}</td>
              <td className="num">{t.gamesCompleted}</td>
              <td className="num">
                <strong>{formatNumber(t.average)}</strong>
              </td>
              <td className="num">
                {t.best !== null ? (
                  <>
                    {t.best} <span className="muted small">({t.bestBy})</span>
                  </>
                ) : (
                  '–'
                )}
              </td>
              <td className="num">{formatNumber(t.strikesPerGame)}</td>
              <td className="num">{formatNumber(t.sparesPerGame)}</td>
              <td className="num">{t.duelsPlayed}</td>
              <td className="num">
                {t.duelsWon}
                {t.duelsPlayed > 0 && <span className="muted small"> ({formatPercent(t.duelsWon / t.duelsPlayed)})</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollTable>
  )
}

/** Schreibt die Namen der Mitglieder an ihre Punkte (abwechselnd darüber/darunter, damit nahe Punkte lesbar bleiben). */
const memberLabels: Plugin<'bar' | 'line'> = {
  id: 'memberLabels',
  afterDatasetsDraw(chart) {
    const meta = chart.getDatasetMeta(0)
    const points = chart.data.datasets[0]?.data as unknown as { name: string; y: string }[] | undefined
    if (!points || meta.hidden) return

    const { ctx } = chart
    ctx.save()
    ctx.font = "600 11px system-ui, 'Segoe UI', Roboto, sans-serif"
    ctx.fillStyle = CHART_THEMES[currentTheme()].labelStrong
    ctx.textAlign = 'center'
    const seen = new Map<string, number>()
    meta.data.forEach((element, i) => {
      const point = points[i]
      const n = seen.get(point.y) ?? 0
      seen.set(point.y, n + 1)
      const above = n % 2 === 0
      ctx.textBaseline = above ? 'bottom' : 'top'
      ctx.fillText(point.name, element.x, element.y + (above ? -9 : 9))
    })
    ctx.restore()
  },
}
