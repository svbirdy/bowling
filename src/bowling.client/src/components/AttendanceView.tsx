import { useEffect, useMemo, useRef, useState } from 'react'
import { attendanceCell, buildAttendance, type AttendanceCell } from '../lib/attendance.ts'
import type { RangeKey } from '../lib/dateRange.ts'
import { formatDate, formatNumber, formatPercent } from '../lib/format.ts'
import { playerHref } from '../lib/router.ts'
import type { ScoreHistoryEntry } from '../lib/types.ts'
import { useChartColors } from '../lib/theme.ts'
import { PlayerFilter } from './PlayerFilter.tsx'

/** So viele Abende zeigt der Kalender auf einmal (etwa ein Jahr); ältere über „Ältere Abende“. */
export const ATTENDANCE_WINDOW = 52

/** So viele Spieler zeigt die Tabelle ohne Suche (die treuesten zuerst). */
const ATTENDANCE_ROWS = 30

const monthFormat = new Intl.DateTimeFormat('de-DE', { month: 'short', year: '2-digit' })

interface Props {
  history: ScoreHistoryEntry[]
  range: RangeKey
}

/** Anwesenheitskalender: wer war an welchem Abend da, mit Quote und Abenden in Folge. */
export function AttendanceView({ history, range }: Props) {
  const calendar = useMemo(() => buildAttendance(history), [history])
  const { evenings: allEvenings, rows } = calendar
  const scroller = useRef<HTMLDivElement>(null)
  // Einmal für die ganze Tabelle, nicht in jeder der über tausend Zellen
  const shades = useChartColors().attendance

  // Fenster über die Abende: Ende (ausschließlich), ohne Wahl die neuesten. Quote und Serien gelten für den ganzen Zeitraum.
  const [chosenEnd, setChosenEnd] = useState<number | null>(null)
  const end = Math.min(chosenEnd ?? allEvenings.length, allEvenings.length)
  const start = Math.max(0, end - ATTENDANCE_WINDOW)
  const evenings = useMemo(() => allEvenings.slice(start, end), [allEvenings, start, end])
  const paged = allEvenings.length > ATTENDANCE_WINDOW

  // Die neuesten Abende des Fensters stehen rechts: dorthin scrollen.
  useEffect(() => {
    const el = scroller.current
    if (el) el.scrollLeft = el.scrollWidth
  }, [calendar, end])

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

  const averagePlayers = allEvenings.reduce((sum, e) => sum + e.players, 0) / allEvenings.length

  return (
    <div className="card stack">
      <div className="chart-header">
        <div>
          <h2>Anwesenheit</h2>
          <span className="muted small">
            {allEvenings.length} {allEvenings.length === 1 ? 'Abend' : 'Abende'} · im Schnitt {formatNumber(Math.round(averagePlayers * 10) / 10)} Spieler pro
            Abend · Quote ab dem ersten Auftritt im Zeitraum
          </span>
        </div>
        <AttendanceLegend />
      </div>

      {paged && (
        <div className="row row--wrap attendance-pager">
          <button type="button" className="button button--small" disabled={start === 0} onClick={() => setChosenEnd(Math.max(ATTENDANCE_WINDOW, start))}>
            ‹ Ältere Abende
          </button>
          <span className="small" aria-live="polite">
            {formatDate(evenings[0].date)} – {formatDate(evenings[evenings.length - 1].date)} · Abende {start + 1}–{end} von {allEvenings.length}
          </span>
          <button
            type="button"
            className="button button--small"
            disabled={end === allEvenings.length}
            onClick={() => setChosenEnd(Math.min(allEvenings.length, end + ATTENDANCE_WINDOW))}
          >
            Neuere Abende ›
          </button>
        </div>
      )}

      <PlayerFilter items={rows} name={(r) => r.name} limit={ATTENDANCE_ROWS}>
        {(visibleRows) => (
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
                {visibleRows.map((r) => (
                  <tr key={r.id}>
                    <th className="attendance__sticky" scope="row">
                      <a className="player-link" href={playerHref(r.id, range)}>
                        {r.name}
                      </a>
                    </th>
                    {evenings.map((e, i) => (
                      <td key={e.date} className="attendance__cell">
                        <Cell cell={attendanceCell(r, start + i)} date={e.date} name={r.name} shades={shades} />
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
                      <a href={`/games/${e.firstGameId}`} title={`${formatDate(e.date)} · ${e.players} Spieler · ${e.games} ${e.games === 1 ? 'Spiel' : 'Spiele'}`}>
                        {e.players}
                      </a>
                    </td>
                  ))}
                  <td colSpan={3} />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </PlayerFilter>
    </div>
  )
}

function Cell({ cell, date, name, shades }: { cell: AttendanceCell; date: string; name: string; shades: readonly string[] }) {
  if (cell.beforeFirst) return <span className="attendance__mark attendance__mark--before" title={`${formatDate(date)}: ${name} noch nicht dabei`} />
  if (cell.games === 0) return <span className="attendance__mark attendance__mark--absent" title={`${formatDate(date)}: ${name} nicht da`} />

  // Eine Farbe in Stufen: je mehr Spiele an dem Abend, desto kräftiger.
  const shade = shades[Math.min(cell.games, shades.length) - 1]
  return (
    <a
      className="attendance__mark"
      // backgroundColor statt background: Die Kurzform würde background-clip aus dem CSS zurücksetzen.
      style={{ backgroundColor: shade }}
      href={`/games/${cell.firstGameId}`}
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
