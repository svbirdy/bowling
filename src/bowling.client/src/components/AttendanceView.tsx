import { useEffect, useMemo, useRef } from 'react'
import { buildAttendance, type AttendanceCell } from '../lib/attendance.ts'
import type { RangeKey } from '../lib/dateRange.ts'
import { formatDate, formatNumber, formatPercent } from '../lib/format.ts'
import { playerHref } from '../lib/router.ts'
import type { ScoreHistoryEntry } from '../lib/types.ts'
import { useChartColors } from '../lib/theme.ts'

const monthFormat = new Intl.DateTimeFormat('de-DE', { month: 'short', year: '2-digit' })

interface Props {
  history: ScoreHistoryEntry[]
  range: RangeKey
}

/** Anwesenheitskalender: wer war an welchem Abend da, mit Quote und Abenden in Folge. */
export function AttendanceView({ history, range }: Props) {
  const calendar = useMemo(() => buildAttendance(history), [history])
  const { evenings, rows } = calendar
  const scroller = useRef<HTMLDivElement>(null)

  // Die neuesten Abende stehen rechts: dorthin scrollen.
  useEffect(() => {
    const el = scroller.current
    if (el) el.scrollLeft = el.scrollWidth
  }, [calendar])

  const months = useMemo(() => {
    const groups: { key: string; label: string; span: number }[] = []
    for (const e of evenings) {
      const key = e.date.slice(0, 7)
      const last = groups[groups.length - 1]
      if (last?.key === key) last.span++
      else {
        const [y, m] = key.split('-').map(Number)
        groups.push({ key, label: monthFormat.format(new Date(y, m - 1, 1)), span: 1 })
      }
    }
    return groups
  }, [evenings])

  const averagePlayers = evenings.reduce((sum, e) => sum + e.players, 0) / evenings.length

  return (
    <div className="card stack">
      <div className="chart-header">
        <div>
          <h2>Anwesenheit</h2>
          <span className="muted small">
            {evenings.length} {evenings.length === 1 ? 'Abend' : 'Abende'} · im Schnitt {formatNumber(Math.round(averagePlayers * 10) / 10)} Spieler pro
            Abend · Quote ab dem ersten Auftritt im Zeitraum
          </span>
        </div>
        <AttendanceLegend />
      </div>

      <div className="attendance" ref={scroller}>
        <table className="attendance__table">
          <thead>
            <tr>
              <th className="attendance__sticky" rowSpan={2}>
                Spieler
              </th>
              {months.map((m) => (
                <th key={m.key} colSpan={m.span} className="attendance__month">
                  {m.span >= 2 ? m.label : ''}
                </th>
              ))}
              <th rowSpan={2} className="num attendance__stat">
                Quote
              </th>
              <th rowSpan={2} className="num attendance__stat" title="Abende in Folge bis zum letzten Abend">
                In Folge
              </th>
              <th rowSpan={2} className="num attendance__stat" title="Meiste Abende in Folge im Zeitraum">
                Rekord
              </th>
            </tr>
            <tr>
              {evenings.map((e) => (
                <th key={e.date} className="attendance__day" title={formatDate(e.date)}>
                  {Number(e.date.slice(8))}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <th className="attendance__sticky" scope="row">
                  <a className="player-link" href={playerHref(r.id, range)}>
                    {r.name}
                  </a>
                </th>
                {r.cells.map((c, i) => (
                  <td key={evenings[i].date} className="attendance__cell">
                    <Cell cell={c} date={evenings[i].date} name={r.name} />
                  </td>
                ))}
                <td className="num attendance__stat" title={`${r.present} von ${r.possible} Abenden`}>
                  <strong>{formatPercent(r.rate)}</strong>
                  <span className="muted small">
                    {' '}
                    {r.present}/{r.possible}
                  </span>
                </td>
                <td className="num attendance__stat">{r.currentStreak}</td>
                <td className="num attendance__stat">{r.longestStreak}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th className="attendance__sticky muted" scope="row">
                Spieler da
              </th>
              {evenings.map((e) => (
                <td key={e.date} className="attendance__count">
                  <a href={`#/games/${e.firstGameId}`} title={`${formatDate(e.date)} · ${e.players} Spieler · ${e.games} ${e.games === 1 ? 'Spiel' : 'Spiele'}`}>
                    {e.players}
                  </a>
                </td>
              ))}
              <td colSpan={3} />
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  )
}

function Cell({ cell, date, name }: { cell: AttendanceCell; date: string; name: string }) {
  const shades = useChartColors().attendance
  if (cell.beforeFirst) return <span className="attendance__mark attendance__mark--before" title={`${formatDate(date)}: ${name} noch nicht dabei`} />
  if (cell.games === 0) return <span className="attendance__mark attendance__mark--absent" title={`${formatDate(date)}: ${name} nicht da`} />

  // Eine Farbe in Stufen: je mehr Spiele an dem Abend, desto kräftiger.
  const shade = shades[Math.min(cell.games, shades.length) - 1]
  return (
    <a
      className="attendance__mark"
      // backgroundColor statt background: Die Kurzform würde background-clip aus dem CSS zurücksetzen.
      style={{ backgroundColor: shade }}
      href={`#/games/${cell.firstGameId}`}
      title={`${formatDate(date)}: ${name} · ${cell.games} ${cell.games === 1 ? 'Spiel' : 'Spiele'} · Ø ${formatNumber(cell.average)}`}
    >
      <span className="visually-hidden">
        {cell.games} {cell.games === 1 ? 'Spiel' : 'Spiele'}
      </span>
    </a>
  )
}

function AttendanceLegend() {
  const shades = useChartColors().attendance
  return (
    <div className="attendance-legend" aria-label="Legende">
      {shades.map((shade, i) => (
        <span key={shade} className="attendance-legend__item">
          <span className="attendance__mark" style={{ background: shade }} />
          {i === shades.length - 1 ? `${i + 1}+ Spiele` : `${i + 1} ${i === 0 ? 'Spiel' : 'Spiele'}`}
        </span>
      ))}
      <span className="attendance-legend__item">
        <span className="attendance__mark attendance__mark--absent" />
        nicht da
      </span>
      <span className="attendance-legend__item">
        <span className="attendance__mark attendance__mark--before" />
        noch nicht dabei
      </span>
    </div>
  )
}
