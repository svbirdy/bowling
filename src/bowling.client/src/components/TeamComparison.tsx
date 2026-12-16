import { useMemo, useState } from 'react'
import { Chart, Line } from 'react-chartjs-2'
import type { ChartData, ChartOptions, Plugin } from 'chart.js'
import { formatDate, formatNumber, formatPercent } from '../lib/format.ts'
import {
  formatQuarter,
  formatShortDate,
  formatShortPeriod,
  type Granularity,
  MANY_MONTHS,
  MANY_POINTS,
  monthsBetween,
  periodAverages,
  periodsBetween,
  QUARTERS_FROM_MONTHS,
} from '../lib/charts.ts'
import { formatPeriod } from '../lib/gameMonths.ts'
import type { TeamStats } from '../lib/types.ts'
import { CHART_THEMES } from '../lib/colors.ts'
import { currentTheme, useChartColors } from '../lib/theme.ts'
import { PlayerFilter } from './PlayerFilter.tsx'
import { ScrollTable } from './ScrollTable.tsx'

const ROW_HEIGHT = 60

/** Vorauswahl im Verlauf, wenn es mehr Teams als Farben gibt (die besten) */
const DEFAULT_TEAMS = 4

/** So viele Teams zeigt der Teamschnitt zunächst (die besten); die übrigen über „Alle anzeigen“ */
const MAX_TEAMS = 15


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
      {/* Viele Teams: Suche und zunächst nur die besten, wie die Spielertabelle der Übersicht */}
      <PlayerFilter items={teams} name={(t) => t.teamName} label="Team suchen" limit={MAX_TEAMS}>
        {(rows) => <TeamTable rows={rows} all={teams} colors={colors} />}
      </PlayerFilter>
    </div>
  )
}

function TeamAverageChart({ teams: all, colors }: { teams: TeamStats[]; colors: Map<number, string> }) {
  const palette = useChartColors()
  // Viele Teams: zunächst nur die besten, sonst wird das Diagramm meterlang und die Namen an den Punkten überlappen.
  const [showAll, setShowAll] = useState(false)
  const teams = useMemo(() => (showAll ? all : all.slice(0, MAX_TEAMS)), [all, showAll])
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
          <span className="muted small">
            Balken: Schnitt aller Spielzettel des Teams · Punkte: Schnitt der einzelnen Mitglieder
            {all.length > MAX_TEAMS && !showAll && ` · die besten ${MAX_TEAMS} von ${all.length} Teams`}
          </span>
        </div>
        {all.length > MAX_TEAMS && (
          <button type="button" className="button button--small" aria-expanded={showAll} onClick={() => setShowAll(!showAll)}>
            {showAll ? `Nur die besten ${MAX_TEAMS}` : `Alle ${all.length} anzeigen`}
          </button>
        )}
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

function TeamTrendChart({ teams: all, colors: teamColors }: { teams: TeamStats[]; colors: Map<number, string> }) {
  const palette = useChartColors()
  // Mehr Teams als unterscheidbare Farben: Auswahl wie bei den Spielern, vorbelegt mit den besten; die Farbe folgt dann
  // dem Platz in der Auswahl. Bei wenigen Teams alle mit fester Teamfarbe und Legende.
  const many = all.length > palette.series.length
  const [slots, setSlots] = useState<Map<number, number> | null>(null)
  // Über Jahre ist ein Punkt je Spieltag nur noch ein Band: dann Schnitt je Monat bzw. Quartal (nach Spielen gewichtet).
  const spannedMonths = useMemo(() => {
    const dates = all.flatMap((t) => t.history.map((h) => h.playedOn)).sort()
    return dates.length === 0 ? 0 : monthsBetween(dates[0], dates[dates.length - 1]).length
  }, [all])
  const granularity: Granularity = spannedMonths > QUARTERS_FROM_MONTHS ? 'quarter' : 'month'
  const periodLabel = granularity === 'quarter' ? 'Quartal' : 'Monat'
  const [byPeriod, setByPeriod] = useState(() => spannedMonths > MANY_MONTHS)
  const selection = useMemo(
    () => slots ?? new Map(all.slice(0, DEFAULT_TEAMS).map((t, i) => [t.teamId, i])),
    [slots, all],
  )
  const full = selection.size >= palette.series.length
  const teams = useMemo(() => (many ? all.filter((t) => selection.has(t.teamId)) : all), [many, all, selection])
  const colors = useMemo(
    () => (many ? new Map([...selection].map(([id, slot]) => [id, palette.series[slot]])) : teamColors),
    [many, selection, palette, teamColors],
  )

  function toggle(teamId: number) {
    const next = new Map(selection)
    if (next.has(teamId)) {
      next.delete(teamId)
    } else {
      const used = new Set(next.values())
      const free = palette.series.findIndex((_, i) => !used.has(i))
      if (free < 0) return
      next.set(teamId, free)
    }
    setSlots(next)
  }

  const chart = useMemo(() => {
    const dates = [...new Set(teams.flatMap((t) => t.history.map((h) => h.playedOn)))].sort()
    // Punkte der x-Achse: Spieltage oder Monate/Quartale; je Team Schnitt und Zahl der Spiele je Punkt.
    const keys = !byPeriod ? dates : dates.length === 0 ? [] : periodsBetween(dates[0], dates[dates.length - 1], granularity)
    const series = teams.map((t) => {
      const points = byPeriod
        ? periodAverages(t.history.map((h) => ({ playedOn: h.playedOn, score: h.average, games: h.gamesCompleted })), granularity)
        : new Map(t.history.map((h) => [h.playedOn, { average: h.average, games: h.gamesCompleted }]))
      return keys.map((k) => points.get(k) ?? null)
    })
    const titles = keys.map(!byPeriod ? formatDate : granularity === 'quarter' ? formatQuarter : formatPeriod)

    const data: ChartData<'line', (number | null)[], string> = {
      labels: keys.map(byPeriod ? formatShortPeriod : formatShortDate),
      datasets: teams.map((t, i) => {
        const color = colors.get(t.teamId)!
        return {
          label: t.teamName,
          data: series[i].map((p) => p?.average ?? null),
          borderColor: color,
          backgroundColor: color,
          borderWidth: 2,
          // Viele Spieltage: Linien ohne Punkte, sonst verschwimmt alles zu einer Fläche.
          pointRadius: keys.length > MANY_POINTS ? 0 : byPeriod ? 3 : 4,
          pointHoverRadius: 6,
          pointBorderColor: palette.separator,
          pointBorderWidth: byPeriod ? 1 : 2,
          tension: byPeriod ? 0.3 : 0,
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
        // Bei vielen Teams dienen die Schalter als Legende.
        legend: { display: !many, position: 'top', align: 'start' },
        tooltip: {
          itemSort: (a, b) => (b.parsed.y ?? 0) - (a.parsed.y ?? 0),
          filter: (item) => item.raw !== null,
          callbacks: {
            title: (items) => titles[items[0]?.dataIndex ?? 0] ?? '',
            label: (item) => {
              const point = series[item.datasetIndex]?.[item.dataIndex]
              return ` ${item.dataset.label}: ${formatNumber(item.parsed.y)}${point ? ` (${point.games} ${point.games === 1 ? 'Spiel' : 'Spiele'})` : ''}`
            },
          },
        },
      },
    }

    return { data, options }
  }, [teams, colors, palette, many, byPeriod, granularity])

  return (
    <div className="card stack">
      <div className="chart-header">
        <div>
          <h2>Verlauf</h2>
          <span className="muted small">Teamschnitt je {byPeriod ? periodLabel : 'Spieltag'}</span>
        </div>
        <div className="segmented" role="group" aria-label="Darstellung">
          <button type="button" aria-pressed={!byPeriod} onClick={() => setByPeriod(false)}>
            Je Spieltag
          </button>
          <button type="button" aria-pressed={byPeriod} onClick={() => setByPeriod(true)}>
            {periodLabel}sschnitt
          </button>
        </div>
      </div>
      {many && (
        <PlayerFilter items={all} name={(t) => t.teamName} label="Team suchen" isSelected={(t) => selection.has(t.teamId)} onPick={(t) => !full && toggle(t.teamId)}>
          {(visible) => (
            <div className="player-toggles" role="group" aria-label="Teams auswählen">
              {visible.map((t) => {
                const slot = selection.get(t.teamId)
                const active = slot !== undefined
                return (
                  <button
                    key={t.teamId}
                    type="button"
                    className="player-toggle"
                    aria-pressed={active}
                    disabled={!active && full}
                    title={!active && full ? `Höchstens ${palette.series.length} Teams gleichzeitig` : undefined}
                    onClick={() => toggle(t.teamId)}
                  >
                    <span className="player-toggle__dot" style={active ? { background: palette.series[slot] } : undefined} />
                    {t.teamName}
                  </button>
                )
              })}
            </div>
          )}
        </PlayerFilter>
      )}
      <div className="chart-box chart-box--trend">
        {teams.length > 0 ? (
          <Line data={chart.data} options={chart.options} aria-label={`Teamschnitt je ${byPeriod ? periodLabel : 'Spieltag'}`} role="img" />
        ) : (
          <div className="empty">Wähle oben mindestens ein Team aus.</div>
        )}
      </div>
    </div>
  )
}

function TeamTable({ rows, all, colors }: { rows: TeamStats[]; all: TeamStats[]; colors: Map<number, string> }) {
  // Platz in der ganzen Rangliste, auch wenn nur ein Teil (Suche) angezeigt wird
  const places = useMemo(() => new Map(all.map((t, i) => [t.teamId, i + 1])), [all])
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
          {rows.map((t) => (
            <tr key={t.teamId}>
              <td className="muted">{t.gamesCompleted > 0 ? places.get(t.teamId) : '–'}</td>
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
    // Je Team und Seite (darüber/darunter) die zuletzt beschriftete rechte Kante: Ein Name, der einen schon
    // geschriebenen überdecken würde, entfällt (bei vielen Mitgliedern dicht beieinander). Der Tooltip nennt ihn trotzdem.
    const lastRight = new Map<string, number>()
    const order = meta.data.map((element, i) => ({ element, point: points[i] })).sort((a, b) => a.element.x - b.element.x)
    for (const { element, point } of order) {
      const width = ctx.measureText(point.name).width
      const left = element.x - width / 2
      const side = [true, false].find((above) => left > (lastRight.get(`${point.y}|${above}`) ?? -Infinity) + 4)
      if (side === undefined) continue
      lastRight.set(`${point.y}|${side}`, element.x + width / 2)
      ctx.textBaseline = side ? 'bottom' : 'top'
      ctx.fillText(point.name, element.x, element.y + (side ? -9 : 9))
    }
    ctx.restore()
  },
}
