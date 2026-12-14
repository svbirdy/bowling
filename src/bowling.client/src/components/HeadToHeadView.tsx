import { useMemo, useState } from 'react'
import { Bar } from 'react-chartjs-2'
import type { ChartData, ChartOptions } from 'chart.js'
import { formatDate, formatNumber, formatPercent } from '../lib/format.ts'
import { formatShortDate } from '../lib/charts.ts'
import { buildHeadToHead, colorShare, DUEL_SCALE, duelColor, type HeadToHead, type PairRecord } from '../lib/headToHead.ts'
import type { ScoreHistoryEntry } from '../lib/types.ts'
import { CHART } from '../lib/colors.ts'
import { ScrollTable } from './ScrollTable.tsx'

const AHEAD_COLOR = CHART.ahead
const BEHIND_COLOR = CHART.behind
const RECENT_MEETINGS = 10

interface Props {
  history: ScoreHistoryEntry[]
}

const balance = (r: { wins: number; losses: number }) => `${r.wins}:${r.losses}`

function describe(a: string, b: string, r: PairRecord) {
  const ties = r.ties ? `, ${r.ties} Unentschieden` : ''
  return `${a} gegen ${b}: ${r.wins} Siege, ${r.losses} Niederlagen${ties} in ${r.meetings.length} gemeinsamen Spielen`
}

/** Direkter Vergleich als Matrix (Zeile gegen Spalte) mit Detailansicht für ein Paar. */
export function HeadToHeadView({ history }: Props) {
  const h2h = useMemo(() => buildHeadToHead(history), [history])

  // Vorauswahl: das Paar mit den meisten gemeinsamen Spielen.
  const defaultPair = useMemo(() => {
    let best: [number, number] | null = null
    let most = 0
    for (const a of h2h.players) {
      for (const b of h2h.players) {
        const n = a.id < b.id ? (h2h.pair(a.id, b.id)?.meetings.length ?? 0) : 0
        if (n > most) [best, most] = [[a.id, b.id], n]
      }
    }
    return best
  }, [h2h])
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
        <Matrix h2h={h2h} selected={selected} onSelect={setChosen} />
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

function Matrix({ h2h, selected, onSelect }: { h2h: HeadToHead; selected: [number, number] | null; onSelect: (pair: [number, number]) => void }) {
  return (
    <ScrollTable label="Duell-Matrix">
      <table className="duel-matrix">
        <thead>
          <tr>
            <th className="duel-matrix__corner" scope="col">
              <span className="muted small">Zeile ↓ gegen Spalte →</span>
            </th>
            {h2h.players.map((p) => (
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
          {h2h.players.map((a) => (
            <tr key={a.id}>
              <th scope="row" className="duel-matrix__row">
                {a.name}
              </th>
              {h2h.players.map((b) => {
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
  const r = h2h.pair(a, b)
  const nameA = h2h.players.find((p) => p.id === a)?.name ?? ''
  const nameB = h2h.players.find((p) => p.id === b)?.name ?? ''
  if (!r) return null

  const avgA = r.meetings.reduce((s, m) => s + m.scoreA, 0) / r.meetings.length
  const avgB = r.meetings.reduce((s, m) => s + m.scoreB, 0) / r.meetings.length
  const diffs = r.meetings.map((m) => m.scoreA - m.scoreB)

  const data: ChartData<'bar', number[], string> = {
    labels: r.meetings.map((m) => formatShortDate(m.playedOn)),
    datasets: [
      {
        label: 'Abstand',
        data: diffs,
        backgroundColor: diffs.map((d) => (d >= 0 ? AHEAD_COLOR : BEHIND_COLOR)),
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
        grid: { color: (ctx) => (ctx.tick.value === 0 ? CHART.zeroLine : CHART.grid) },
      },
    },
    plugins: {
      legend: { display: false },
      tooltip: {
        callbacks: {
          title: (items) => formatDate(r.meetings[items[0]?.dataIndex ?? 0].playedOn),
          label: (item) => {
            const m = r.meetings[item.dataIndex]
            const d = m.scoreA - m.scoreB
            return ` ${nameA} ${m.scoreA} : ${m.scoreB} ${nameB} (${d > 0 ? '+' : ''}${d})`
          },
        },
      },
    },
  }

  return (
    <div className="card stack">
      <div className="chart-header">
        <div>
          <h2>
            {nameA} gegen {nameB}
          </h2>
          <span className="muted small">
            {r.meetings.length} gemeinsame Spiele · {r.wins} Siege · {r.losses} Niederlagen
            {r.ties > 0 && ` · ${r.ties} Unentschieden`} · Ø {formatNumber(Math.round(avgA * 10) / 10)} : {formatNumber(Math.round(avgB * 10) / 10)}
          </span>
        </div>
        <button type="button" className="button" onClick={onSwap}>
          ⇄ Perspektive tauschen
        </button>
      </div>

      <div className="duel-detail">
        <div>
          <span className="muted small">Punkteabstand je Spiel (über null: {nameA} vorne)</span>
          <div className="chart-box chart-box--duel">
            <Bar data={data} options={options} aria-label={`Punkteabstand ${nameA} gegen ${nameB} je Spiel`} role="img" />
          </div>
        </div>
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
              {r.meetings
                .slice(-RECENT_MEETINGS)
                .reverse()
                .map((m) => {
                  const d = m.scoreA - m.scoreB
                  return (
                    <tr key={m.gameId}>
                      <td>
                        <a href={`#/games/${m.gameId}`}>{formatDate(m.playedOn)}</a>
                      </td>
                      <td className="num">{d > 0 ? <strong>{m.scoreA}</strong> : m.scoreA}</td>
                      <td className="num">{d < 0 ? <strong>{m.scoreB}</strong> : m.scoreB}</td>
                      <td className="num">{d > 0 ? `+${d}` : d}</td>
                    </tr>
                  )
                })}
            </tbody>
          </table>
          {r.meetings.length > RECENT_MEETINGS && (
            <p className="muted small note duel-detail__note">Die letzten {RECENT_MEETINGS} von {r.meetings.length} Spielen.</p>
          )}
        </ScrollTable>
      </div>
    </div>
  )
}
