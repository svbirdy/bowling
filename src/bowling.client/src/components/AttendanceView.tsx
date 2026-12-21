import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { api } from '../lib/api.ts'
import {
  attendanceCell,
  attendanceTableRows,
  attendanceWindow,
  attendanceYears,
  buildAttendance,
  presentPerEvening,
  teamMembers,
  teamOptions,
  type AttendanceCell,
  type AttendanceRow,
  type TeamOption,
} from '../lib/attendance.ts'
import type { RangeKey } from '../lib/dateRange.ts'
import { formatDate, formatNumber, formatPercent } from '../lib/format.ts'
import { rovingGrid } from '../lib/gridNavigation.ts'
import { navigate, playerHref, statsHref, type TeamFilter } from '../lib/router.ts'
import type { ScoreHistoryEntry } from '../lib/types.ts'
import { useAsync } from '../lib/useAsync.ts'
import { useChartColors } from '../lib/theme.ts'
import { PlayerFilter } from './PlayerFilter.tsx'

/** Bis zu so vielen Abenden zeigt der Kalender alle; bei mehr die neuesten so vielen und ältere Jahre über die Jahresleiste. */
export const ATTENDANCE_WINDOW = 52

/** So viele Spieler zeigt die Tabelle ohne Auswahl (die treuesten zuerst); der Rest über einen Knopf darunter. */
const ATTENDANCE_ROWS = 30

const monthFormat = new Intl.DateTimeFormat('de-DE', { month: 'short', year: '2-digit' })

interface Props {
  history: ScoreHistoryEntry[]
  range: RangeKey
  /** gezeigtes Jahr (aus der URL); ohne die neuesten Abende */
  year?: string
  /** nur die Mitglieder dieses Teams (aus der URL); ohne alle Spieler */
  team?: TeamFilter
}

/** Anwesenheitskalender: wer war an welchem Abend da, mit Quote und Abenden in Folge. */
export function AttendanceView({ history, range, year, team }: Props) {
  const calendar = useMemo(() => buildAttendance(history), [history])
  const { evenings: allEvenings, rows: allRows } = calendar

  // Team-Filter nach aktueller Zuordnung. Er wählt nur Zeilen aus: Die Abende bleiben die des ganzen Vereins, sonst
  // fielen Abende ohne Teammitglied weg und die Quoten sähen besser aus, als sie sind.
  const players = useAsync(() => api.players.list(), [])
  const options = useMemo(() => (players.data ? teamOptions(players.data) : null), [players.data])
  // Ein Team, das es nicht (mehr) gibt, filtert nicht.
  const activeTeam =
    team !== undefined && options && (team === 'none' ? options.unassigned : options.teams.some((t) => t.id === team)) ? team : undefined
  const rows = useMemo(() => {
    if (activeTeam === undefined || !players.data) return allRows
    const members = teamMembers(players.data, activeTeam)
    return allRows.filter((r) => members.has(r.id))
  }, [allRows, players.data, activeTeam])
  const teamPresent = useMemo(() => (activeTeam === undefined ? null : presentPerEvening(rows, allEvenings.length)), [activeTeam, rows, allEvenings.length])
  // Mit Team in der URL erst die Zuordnung abwarten, statt kurz alle Spieler zu zeigen
  const waitingForTeams = team !== undefined && !players.data && !players.error
  const teamName = activeTeam === 'none' ? 'ohne Team' : options?.teams.find((t) => t.id === activeTeam)?.name

  // Spielerauswahl (Schalter über der Tabelle); ohne Auswahl die ersten ATTENDANCE_ROWS oder alle
  const [selected, setSelected] = useState<ReadonlySet<number>>(() => new Set())
  const [showAll, setShowAll] = useState(false)
  const toggle = (id: number) =>
    setSelected((prev) => {
      const next = new Set(prev)
      if (!next.delete(id)) next.add(id)
      return next
    })
  const table = attendanceTableRows(rows, selected, showAll, ATTENDANCE_ROWS)
  const visibleRows = table.rows
  // Einmal für die ganze Tabelle, nicht in jeder der über tausend Zellen
  const shades = useChartColors().attendance

  // Ausschnitt: bei vielen Abenden ein Jahr (aus der URL) oder die neuesten. Quote und Serien gelten für den ganzen Zeitraum.
  const paged = allEvenings.length > ATTENDANCE_WINDOW
  const years = useMemo(() => (paged ? attendanceYears(allEvenings) : []), [allEvenings, paged])
  const shown = paged ? attendanceWindow(allEvenings, year, ATTENDANCE_WINDOW) : { start: 0, end: allEvenings.length, year: undefined }
  const { start, end } = shown
  const evenings = useMemo(() => allEvenings.slice(start, end), [allEvenings, start, end])
  const hintId = useId()
  const scroller = useRef<HTMLDivElement>(null)

  // Die neuesten Abende des Ausschnitts stehen rechts: dorthin scrollen.
  useEffect(() => {
    const el = scroller.current
    if (el) el.scrollLeft = el.scrollWidth
  }, [calendar, start, end])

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

      {!!options?.teams.length && (
        <TeamSelect
          teams={options.teams}
          unassigned={options.unassigned}
          value={activeTeam}
          onChange={(t) => navigate(statsHref('attendance', range, { year: shown.year, team: t }))}
        />
      )}

      {paged && (
        <YearBar
          years={years}
          current={shown.year}
          hrefFor={(y) => statsHref('attendance', range, { year: y, team: activeTeam })}
          status={`${formatDate(evenings[0].date)} – ${formatDate(evenings[evenings.length - 1].date)} · ${evenings.length} von ${allEvenings.length} Abenden`}
        />
      )}

      {waitingForTeams && <div className="muted">Lade Teams …</div>}
      {!waitingForTeams && activeTeam !== undefined && rows.length === 0 && (
        <div className="empty">
          {activeTeam === 'none' ? 'Kein Spieler ohne Team' : `Niemand aus ${teamName}`} hat im gewählten Zeitraum gespielt.
        </div>
      )}

      {!waitingForTeams && rows.length > 0 && (
        <PlayerToggles rows={rows} selected={selected} onToggle={toggle} onClear={() => setSelected(new Set())} />
      )}

      {!waitingForTeams && rows.length > 0 && (
        <>
          <div className="attendance" ref={scroller}>
            {/* Ein Tabstopp für die ganze Tabelle, darin Pfeiltasten (sonst über tausend Links per Tab) */}
            <table className="attendance__table" ref={rovingGrid} aria-describedby={hintId}>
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
                {visibleRows.map((r, row) => (
                  <tr key={r.id}>
                    <th className="attendance__sticky" scope="row">
                      <a className="player-link" href={playerHref(r.id, range)} tabIndex={-1} data-grid-row={row} data-grid-col={0}>
                        {r.name}
                      </a>
                    </th>
                    {evenings.map((e, i) => (
                      <td key={e.date} className="attendance__cell">
                        <Cell cell={attendanceCell(r, start + i)} date={e.date} name={r.name} shades={shades} row={row} col={i + 1} />
                      </td>
                    ))}
                    <td className="num attendance__stat attendance__quote" title={`${r.present} von ${r.possible} Abenden`}>
                      <strong>{formatPercent(r.rate)}</strong>
                      {/* Leerzeichen für Screenreader und Kopieren; sichtbar steht der Bruch darunter */}{' '}
                      <span className="muted attendance__fraction">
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
                    {activeTeam === undefined ? 'Spieler da' : activeTeam === 'none' ? 'Ohne Team da' : 'Aus dem Team da'}
                  </th>
                  {evenings.map((e, i) => {
                    const present = teamPresent?.[start + i]
                    const games = `${e.games} ${e.games === 1 ? 'Spiel' : 'Spiele'}`
                    return (
                      <td key={e.date} className="attendance__count">
                        <a
                          href={`/games/${e.firstGameId}`}
                          tabIndex={-1}
                          data-grid-row={visibleRows.length}
                          data-grid-col={i + 1}
                          title={
                            present === undefined
                              ? `${formatDate(e.date)} · ${e.players} Spieler · ${games}`
                              : `${formatDate(e.date)} · ${present} von ${e.players} Spielern · ${games}`
                          }
                        >
                          {present ?? e.players}
                        </a>
                      </td>
                    )
                  })}
                  <td colSpan={3} />
                </tr>
              </tfoot>
            </table>
            <p id={hintId} className="visually-hidden">
              Mit den Pfeiltasten von Feld zu Feld; Pos1 und Ende springen an Anfang und Ende der Zeile.
            </p>
          </div>
          {(table.hidden > 0 || showAll) && selected.size === 0 && (
            <div className="row row--wrap">
              <span className="muted small">
                {table.rows.length} von {rows.length} Spielern
              </span>
              <button type="button" className="button button--small" aria-expanded={showAll} onClick={() => setShowAll(!showAll)}>
                {showAll ? `Nur die ersten ${ATTENDANCE_ROWS} zeigen` : `Alle ${rows.length} Spieler in der Tabelle zeigen`}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  )
}

/**
 * Spielerauswahl wie in der Formkurve: Schalter, ab vielen Spielern mit Suche (Enter wählt den ersten Treffer).
 * Ohne Auswahl zeigt die Tabelle alle Spieler, mit Auswahl genau die gewählten.
 */
function PlayerToggles({
  rows,
  selected,
  onToggle,
  onClear,
}: {
  rows: AttendanceRow[]
  selected: ReadonlySet<number>
  onToggle: (id: number) => void
  onClear: () => void
}) {
  const picked = rows.filter((r) => selected.has(r.id)).length
  return (
    <PlayerFilter items={rows} name={(r) => r.name} isSelected={(r) => selected.has(r.id)} onPick={(r) => onToggle(r.id)}>
      {(visible) => (
        <div className="player-toggles" role="group" aria-label="Spieler in der Tabelle">
          {visible.map((r) => (
            <button key={r.id} type="button" className="player-toggle" aria-pressed={selected.has(r.id)} onClick={() => onToggle(r.id)}>
              {r.name}
            </button>
          ))}
          {picked > 0 && (
            <button type="button" className="button button--small" onClick={onClear}>
              Auswahl aufheben ({picked})
            </button>
          )}
        </div>
      )}
    </PlayerFilter>
  )
}

/** Auswahl des Teams; ändert die URL (?team=), wie die Auswahl des Zeitraums. */
function TeamSelect({
  teams,
  unassigned,
  value,
  onChange,
}: {
  teams: TeamOption[]
  /** es gibt Spieler ohne Team: dafür eine eigene Wahl */
  unassigned: boolean
  value: TeamFilter | undefined
  onChange: (team: TeamFilter | undefined) => void
}) {
  const id = useId()
  return (
    <div className="range-filter">
      <label className="range-filter__label" htmlFor={id}>
        Team
      </label>
      <select
        id={id}
        value={value === undefined ? '' : value === 'none' ? 'ohne' : String(value)}
        onChange={(e) => {
          const v = e.target.value
          onChange(v === '' ? undefined : v === 'ohne' ? 'none' : Number(v))
        }}
      >
        <option value="">Alle Spieler</option>
        {teams.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
        {unassigned && <option value="ohne">Ohne Team</option>}
      </select>
      {value !== undefined && <span className="muted small">aktuelle Teamzugehörigkeit</span>}
    </div>
  )
}

/**
 * Jahresleiste über dem Kalender (nur bei mehr Abenden, als er auf einmal zeigt): jedes Jahr mit Abenden und
 * „Zuletzt“ (die neuesten Abende), dazu Schritte zum Nachbarn (‹ ›) und an Anfang und Ende (« »). Links statt
 * Schaltflächen: Das Jahr steht in der URL.
 */
function YearBar({
  years,
  current,
  hrefFor,
  status,
}: {
  /** das älteste zuerst */
  years: string[]
  /** gezeigtes Jahr; ohne „Zuletzt“ */
  current: string | undefined
  hrefFor: (year: string | undefined) => string
  status: string
}) {
  // Reihenfolge wie im Kalender: das älteste links, „Zuletzt“ ganz rechts
  const steps = [...years, undefined]
  const index = steps.indexOf(current)
  const label = (year: string | undefined) => year ?? 'Zuletzt'

  const last = steps.length - 1
  /**
   * Schritt zur Stelle `to` mit fester Beschriftung (das Ziel steht in der Kurzinfo); ohne Ziel (am Rand oder schon
   * dort) eine gesperrte Schaltfläche mit demselben Text, damit die Leiste nicht springt.
   */
  const step = (to: number, text: string) =>
    to >= 0 && to <= last && to !== index ? (
      <a className="button button--small" href={hrefFor(steps[to])} title={steps[to] ? `Zum Jahr ${steps[to]}` : 'Zu den neuesten Abenden'}>
        {text}
      </a>
    ) : (
      <button type="button" className="button button--small" disabled>
        {text}
      </button>
    )

  return (
    <div className="row row--wrap">
      <nav className="attendance-years" aria-label="Abende nach Jahr">
        {step(0, '« Erstes')}
        {step(index - 1, '‹ Früher')}
        {/* Umbrechen statt seitlich scrollen: Auch auf dem Handy sind alle Jahre zu sehen. */}
        <div className="segmented segmented--wrap">
          {steps.map((y) => (
            <a key={label(y)} href={hrefFor(y)} aria-current={y === current ? 'page' : undefined}>
              {label(y)}
            </a>
          ))}
        </div>
        {step(index + 1, 'Später ›')}
        {step(last, 'Zuletzt »')}
      </nav>
      <span className="small" aria-live="polite">
        {status}
      </span>
    </div>
  )
}

function Cell({
  cell,
  date,
  name,
  shades,
  row,
  col,
}: {
  cell: AttendanceCell
  date: string
  name: string
  shades: readonly string[]
  /** Stelle im Raster für die Pfeiltasten */
  row: number
  col: number
}) {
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
      tabIndex={-1}
      data-grid-row={row}
      data-grid-col={col}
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
