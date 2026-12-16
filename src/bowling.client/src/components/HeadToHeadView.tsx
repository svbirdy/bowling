import { useMemo, useState } from 'react'
import { Bar } from 'react-chartjs-2'
import type { ChartData, ChartOptions } from 'chart.js'
import { formatDate, formatNumber, formatPercent } from '../lib/format.ts'
import { formatQuarter, formatShortDate, formatShortPeriod, MANY_POINTS } from '../lib/charts.ts'
import { formatPeriod } from '../lib/gameMonths.ts'
import {
  buildHeadToHead,
  colorShare,
  DUEL_SCALE,
  duelColor,
  meetingGranularity,
  meetingsByPeriod,
  type DuelPlayer,
  type HeadToHead,
  type Meeting,
  type PairRecord,
} from '../lib/headToHead.ts'
import type { ScoreHistoryEntry } from '../lib/types.ts'
import { useChartColors } from '../lib/theme.ts'
import { PlayerFilter } from './PlayerFilter.tsx'
import { ScrollTable } from './ScrollTable.tsx'

const RECENT_MEETINGS = 10

/** Mehr Spieler passen nicht lesbar in die Matrix; bei mehr wählt man aus. */
const MATRIX_MAX = 12
const DEFAULT_MATRIX = 8

interface Props {
  history: ScoreHistoryEntry[]
}

const balance = (r: { wins: number; losses: number }) => `${r.wins}:${r.losses}`

function describe(a: string, b: string, r: PairRecord) {
  const ties = r.ties ? `, ${r.ties} Unentschieden` : ''
  return `${a} gegen ${b}: ${r.wins} Siege, ${r.losses} Niederlagen${ties} in ${r.games} gemeinsamen Spielen`
}

/** Direkter Vergleich als Matrix (Zeile gegen Spalte) mit Detailansicht für ein Paar. */
export function HeadToHeadView({ history }: Props) {
  const h2h = useMemo(() => buildHeadToHead(history), [history])

  // Viele Spieler passen nicht lesbar in eine Matrix: dann nur eine Auswahl, vorbelegt mit den Spielern mit den meisten Duellen.
  const many = h2h.players.length > MATRIX_MAX
  const byActivity = useMemo(() => [...h2h.players].sort((a, b) => b.duels - a.duels || a.name.localeCompare(b.name, 'de')), [h2h])
  const [picked, setPicked] = useState<Set<number> | null>(null)
  const members = useMemo(() => picked ?? new Set(byActivity.slice(0, DEFAULT_MATRIX).map((p) => p.id)), [picked, byActivity])
  const shown = useMemo(() => (many ? h2h.players.filter((p) => members.has(p.id)) : h2h.players), [many, h2h, members])
  const full = members.size >= MATRIX_MAX

  function toggleMember(id: number) {
    const next = new Set(members)
    if (next.has(id)) next.delete(id)
    else if (!full) next.add(id)
    setPicked(next)
  }

  // Vorauswahl: das Paar mit den meisten gemeinsamen Spielen unter den gezeigten Spielern.
  const defaultPair = useMemo(() => {
    let best: [number, number] | null = null
    let most = 0
    for (const a of shown) {
      for (const b of shown) {
        const n = a.id < b.id ? (h2h.pair(a.id, b.id)?.games ?? 0) : 0
        if (n > most) [best, most] = [[a.id, b.id], n]
      }
    }
    return best
  }, [h2h, shown])
  const [chosen, setChosen] = useState<[number, number] | null>(null)
  const selected = chosen ?? defaultPair

  if (h2h.players.length < 2) {
    return <div className="empty">Für den direkten Vergleich braucht es Spiele mit mindestens zwei Teilnehmern.</div>
  }

  return (
    <div className="stack">
      <div className="card stack">
        <div>
          <h2>Direkter Vergleich</h2>
          <span className="muted small">
            Zeile gegen Spalte: Siege : Niederlagen in gemeinsamen Spielen (höhere Punktzahl gewinnt). Bei wenigen gemeinsamen Spielen ist die Farbe blasser. Auf ein Feld klicken für Details.
          </span>
        </div>
        {many && (
          <div className="stack stack--tight">
            <span className="small">
              Spieler in der Matrix: {members.size} von {h2h.players.length} (höchstens {MATRIX_MAX}), vorausgewählt die mit den meisten
              Duellen
            </span>
            <PlayerFilter items={byActivity} name={(p) => p.name} isSelected={(p) => members.has(p.id)} onPick={(p) => toggleMember(p.id)}>
              {(visible) => (
                <div className="player-toggles" role="group" aria-label="Spieler in der Matrix">
                  {visible.map((p) => {
                    const active = members.has(p.id)
                    return (
                      <button
                        key={p.id}
                        type="button"
                        className="player-toggle"
                        aria-pressed={active}
                        disabled={!active && full}
                        title={!active && full ? `Höchstens ${MATRIX_MAX} Spieler gleichzeitig` : `${p.duels} Duelle`}
                        onClick={() => toggleMember(p.id)}
                      >
                        {p.name}
                      </button>
                    )
                  })}
                </div>
              )}
            </PlayerFilter>
          </div>
        )}
        {shown.length >= 2 ? (
          <Matrix h2h={h2h} players={shown} selected={selected} onSelect={setChosen} />
        ) : (
          <div className="empty">Wähle mindestens zwei Spieler für die Matrix aus.</div>
        )}
        <div className="duel-legend" aria-hidden="true">
          {DUEL_SCALE.map((s, i) => (
            <span key={i} className="duel-legend__step" style={{ background: s.color }} />
          ))}
          <span className="duel-legend__labels">
            <span>deutlich hinten</span>
            <span>ausgeglichen</span>
            <span>deutlich vorne</span>
          </span>
        </div>
      </div>

      {selected && <PairDetail h2h={h2h} a={selected[0]} b={selected[1]} onSwap={() => setChosen([selected[1], selected[0]])} />}
    </div>
  )
}

function Matrix({
  h2h,
  players,
  selected,
  onSelect,
}: {
  h2h: HeadToHead
  /** Zeilen und Spalten */
  players: DuelPlayer[]
  selected: [number, number] | null
  onSelect: (pair: [number, number]) => void
}) {
  return (
    <ScrollTable label="Duell-Matrix">
      <table className="duel-matrix">
        <thead>
          <tr>
            <th className="duel-matrix__corner" scope="col">
              <span className="muted small">Zeile ↓ gegen Spalte →</span>
            </th>
            {players.map((p) => (
              <th key={p.id} scope="col" className="duel-matrix__col">
                {p.name}
              </th>
            ))}
            <th scope="col" className="duel-matrix__total">
              Gesamt
            </th>
          </tr>
        </thead>
        <tbody>
          {players.map((a) => (
            <tr key={a.id}>
              <th scope="row" className="duel-matrix__row">
                {a.name}
              </th>
              {players.map((b) => {
                if (a.id === b.id) return <td key={b.id} className="duel-matrix__self" aria-hidden="true" />
                const r = h2h.pair(a.id, b.id)
                if (!r) {
                  return (
                    <td key={b.id} className="duel-matrix__empty" title={`${a.name} und ${b.name} haben noch nicht gemeinsam gespielt`}>
                      –
                    </td>
                  )
                }
                const isSelected = selected?.[0] === a.id && selected?.[1] === b.id
                return (
                  <td key={b.id} className="duel-matrix__cell">
                    <button
                      type="button"
                      style={duelColor(colorShare(r))}
                      className={isSelected ? 'is-selected' : undefined}
                      aria-pressed={isSelected}
                      title={describe(a.name, b.name, r)}
                      // Sichtbarer Text vorn im Namen, damit Sprachsteuerung die Schaltfläche findet (WCAG 2.5.3).
                      aria-label={`${balance(r)}${r.ties > 0 ? `=${r.ties}` : ''} – ${describe(a.name, b.name, r)}`}
                      onClick={() => onSelect([a.id, b.id])}
                    >
                      {balance(r)}
                      {r.ties > 0 && <span className="duel-matrix__ties">={r.ties}</span>}
                    </button>
                  </td>
                )
              })}
              <td className="duel-matrix__total" title={`${a.name}: ${a.wins} Siege, ${a.losses} Niederlagen, ${a.ties} Unentschieden`}>
                <strong>{formatPercent(a.share)}</strong>
                <span className="muted small"> {balance(a)}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollTable>
  )
}

function PairDetail({ h2h, a, b, onSwap }: { h2h: HeadToHead; a: number; b: number; onSwap: () => void }) {
  const colors = useChartColors()
  const r = h2h.pair(a, b)
  const meetings = useMemo(() => h2h.meetings(a, b), [h2h, a, b])
  const nameA = h2h.players.find((p) => p.id === a)?.name ?? ''
  const nameB = h2h.players.find((p) => p.id === b)?.name ?? ''
  if (!r || meetings.length === 0) return null

  const avgA = meetings.reduce((s, m) => s + m.scoreA, 0) / meetings.length
  const avgB = meetings.reduce((s, m) => s + m.scoreB, 0) / meetings.length

  return (
    <div className="card stack">
      <div className="chart-header">
        <div>
          <h2>
            {nameA} gegen {nameB}
          </h2>
          <span className="muted small">
            {meetings.length} gemeinsame Spiele · {r.wins} Siege · {r.losses} Niederlagen
            {r.ties > 0 && ` · ${r.ties} Unentschieden`} · Ø {formatNumber(Math.round(avgA * 10) / 10)} : {formatNumber(Math.round(avgB * 10) / 10)}
          </span>
        </div>
        <button type="button" className="button" onClick={onSwap}>
          ⇄ Perspektive tauschen
        </button>
      </div>

      <div className="duel-detail">
        <DifferenceChart meetings={meetings} nameA={nameA} nameB={nameB} colors={colors} />
        <RecentMeetings meetings={meetings} nameA={nameA} nameB={nameB} />
      </div>
    </div>
  )
}

const signedNumber = (d: number) => (d > 0 ? `+${formatNumber(d)}` : d < 0 ? `−${formatNumber(-d)}` : '±0')

/**
 * Punkteabstand je Spiel. Ab MANY_POINTS gemeinsamen Spielen wären die Balken auf dem Handy nur noch Striche (und das
 * Zeichnen teuer): dann der mittlere Abstand je Monat bzw. Quartal.
 */
function DifferenceChart({ meetings, nameA, nameB, colors }: { meetings: Meeting[]; nameA: string; nameB: string; colors: ReturnType<typeof useChartColors> }) {
  const byPeriod = meetings.length > MANY_POINTS
  const granularity = meetingGranularity(meetings)
  const periods = useMemo(() => (byPeriod ? meetingsByPeriod(meetings, granularity) : []), [byPeriod, meetings, granularity])
  const periodLabel = granularity === 'quarter' ? 'Quartal' : 'Monat'

  if (byPeriod) {
    const data: ChartData<'bar', (number | null)[], string> = {
      labels: periods.map((p) => formatShortPeriod(p.period)),
      datasets: [
        {
          label: 'Mittlerer Abstand',
          data: periods.map((p) => p.difference),
          backgroundColor: periods.map((p) => ((p.difference ?? 0) >= 0 ? colors.ahead : colors.behind)),
          borderRadius: 3,
          maxBarThickness: 28,
        },
      ],
    }
    const options: ChartOptions<'bar'> = {
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        x: { grid: { display: false }, ticks: { autoSkip: true, maxRotation: 0 } },
        y: {
          ticks: { precision: 0, callback: (v) => (Number(v) > 0 ? `+${v}` : `${v}`) },
          grid: { color: (ctx) => (ctx.tick.value === 0 ? colors.zeroLine : colors.grid) },
        },
      },
      plugins: {
        legend: { display: false },
        tooltip: {
          filter: (item) => item.raw !== null,
          callbacks: {
            title: (items) => {
              const p = periods[items[0]?.dataIndex ?? 0]
              return granularity === 'quarter' ? formatQuarter(p.period) : formatPeriod(p.period)
            },
            label: (item) => {
              const p = periods[item.dataIndex]
              const ties = p.ties ? `, ${p.ties} Unentschieden` : ''
              return [` Ø ${signedNumber(p.difference ?? 0)} Punkte für ${nameA}`, ` ${p.games} Spiele: ${p.wins} Siege, ${p.losses} Niederlagen${ties}`]
            },
          },
        },
      },
    }
    return (
      <div>
        <span className="muted small">
          Mittlerer Punkteabstand je {periodLabel} (über null: {nameA} vorne)
        </span>
        <div className="chart-box chart-box--duel">
          <Bar data={data} options={options} aria-label={`Mittlerer Punkteabstand ${nameA} gegen ${nameB} je ${periodLabel}`} role="img" />
        </div>
      </div>
    )
  }

  const diffs = meetings.map((m) => m.scoreA - m.scoreB)
  const data: ChartData<'bar', number[], string> = {
    labels: meetings.map((m) => formatShortDate(m.playedOn)),
    datasets: [
      {
        label: 'Abstand',
        data: diffs,
        backgroundColor: diffs.map((d) => (d >= 0 ? colors.ahead : colors.behind)),
        borderRadius: 3,
        maxBarThickness: 28,
      },
    ],
  }
  const options: ChartOptions<'bar'> = {
    responsive: true,
    maintainAspectRatio: false,
    scales: {
      x: { grid: { display: false }, ticks: { autoSkip: true, maxRotation: 0 } },
      y: {
        ticks: { precision: 0, callback: (v) => (Number(v) > 0 ? `+${v}` : `${v}`) },
        grid: { color: (ctx) => (ctx.tick.value === 0 ? colors.zeroLine : colors.grid) },
      },
    },
    plugins: {
      legend: { display: false },
      tooltip: {
        callbacks: {
          title: (items) => formatDate(meetings[items[0]?.dataIndex ?? 0].playedOn),
          label: (item) => {
            const m = meetings[item.dataIndex]
            const d = m.scoreA - m.scoreB
            return ` ${nameA} ${m.scoreA} : ${m.scoreB} ${nameB} (${d > 0 ? '+' : ''}${d})`
          },
        },
      },
    },
  }

  return (
    <div>
      <span className="muted small">Punkteabstand je Spiel (über null: {nameA} vorne)</span>
      <div className="chart-box chart-box--duel">
        <Bar data={data} options={options} aria-label={`Punkteabstand ${nameA} gegen ${nameB} je Spiel`} role="img" />
      </div>
    </div>
  )
}

/** Die letzten gemeinsamen Spiele, das neueste zuerst */
function RecentMeetings({ meetings, nameA, nameB }: { meetings: Meeting[]; nameA: string; nameB: string }) {
  return (
    <ScrollTable label={`Gemeinsame Spiele von ${nameA} und ${nameB}`}>
      <table className="table">
        <thead>
          <tr>
            <th>Datum</th>
            <th className="num">{nameA}</th>
            <th className="num">{nameB}</th>
            <th className="num">Abstand</th>
          </tr>
        </thead>
        <tbody>
          {meetings
            .slice(-RECENT_MEETINGS)
            .reverse()
            .map((m) => {
              const d = m.scoreA - m.scoreB
              return (
                <tr key={m.gameId}>
                  <td>
                    <a href={`/games/${m.gameId}`}>{formatDate(m.playedOn)}</a>
                  </td>
                  <td className="num">{d > 0 ? <strong>{m.scoreA}</strong> : m.scoreA}</td>
                  <td className="num">{d < 0 ? <strong>{m.scoreB}</strong> : m.scoreB}</td>
                  <td className="num">{d > 0 ? `+${d}` : d}</td>
                </tr>
              )
            })}
        </tbody>
      </table>
      {meetings.length > RECENT_MEETINGS && (
        <p className="muted small note duel-detail__note">Die letzten {RECENT_MEETINGS} von {meetings.length} Spielen.</p>
      )}
    </ScrollTable>
  )
}
