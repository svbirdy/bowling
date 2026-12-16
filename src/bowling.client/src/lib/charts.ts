import { CHART_THEMES, MAX_SERIES, type Theme } from './colors.ts'
import { currentTheme, subscribeTheme } from './theme.ts'
import {
  BarController,
  BarElement,
  CategoryScale,
  Chart,
  Filler,
  Legend,
  LinearScale,
  LineController,
  LineElement,
  PointElement,
  RadarController,
  RadialLinearScale,
  Tooltip,
} from 'chart.js'

// Nur die benötigten Bausteine registrieren (hält das Bundle klein).
Chart.register(
  BarController,
  BarElement,
  CategoryScale,
  Filler,
  Legend,
  LinearScale,
  LineController,
  LineElement,
  PointElement,
  RadarController,
  RadialLinearScale,
  Tooltip,
)

Chart.defaults.font.family = "system-ui, 'Segoe UI', Roboto, sans-serif"
Chart.defaults.plugins.tooltip.padding = 10
Chart.defaults.plugins.tooltip.cornerRadius = 8
Chart.defaults.plugins.legend.labels.usePointStyle = true
Chart.defaults.plugins.legend.labels.boxHeight = 8

/** Farben, die Diagramme nicht selbst setzen (Achsen, Gitter, Tooltip), aus dem aktuellen Schema. */
function applyThemeDefaults(theme: Theme) {
  const colors = CHART_THEMES[theme]
  Chart.defaults.color = colors.label
  Chart.defaults.borderColor = colors.grid
  Chart.defaults.plugins.tooltip.backgroundColor = colors.tooltip
}

applyThemeDefaults(currentTheme())
// Beim Wechsel des Schemas: Voreinstellungen umstellen und alle Diagramme neu zeichnen, auch die, deren eigene
// Optionen sich nicht ändern. Diese Anmeldung läuft beim Laden des Moduls, also vor der von React: Komponenten, die
// danach mit neuen Farben rendern, finden die Voreinstellungen schon umgestellt.
subscribeTheme(() => {
  applyThemeDefaults(currentTheme())
  Object.values(Chart.instances).forEach((chart) => chart.update())
})

export { MAX_SERIES }

/** ISO-Datum (YYYY-MM-DD) → „14.12.26" */
export function formatShortDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-')
  return `${d}.${m}.${y.slice(2)}`
}

/** Gleitender Mittelwert über die letzten `window` Werte (am Anfang über die vorhandenen). */
export function movingAverage(values: number[], window: number): number[] {
  return values.map((_, i) => {
    const slice = values.slice(Math.max(0, i - window + 1), i + 1)
    return Math.round((slice.reduce((a, b) => a + b, 0) / slice.length) * 10) / 10
  })
}

/** Ab so vielen Punkten (Spiele bzw. Spieltage) zeichnen Verlaufslinien keine Punkte mehr: Sie verschwimmen sonst zu einer Fläche. */
export const MANY_POINTS = 150

/** Ab so vielen Monaten im Verlauf beginnt die Formkurve mit dem Schnitt je Monat bzw. Quartal: Über Jahre sagt ein Schnitt über wenige Spiele nichts mehr. */
export const MANY_MONTHS = 24

/** Ab so vielen Monaten fasst die Formkurve Quartale statt Monate zusammen, damit die Linie lesbar bleibt (10 Jahre: 40 statt 120 Punkte). */
export const QUARTERS_FROM_MONTHS = 36

/** Zeitabschnitt, über den gemittelt wird */
export type Granularity = 'month' | 'quarter'

/** Abschnitt eines ISO-Datums: „2025-03" (Monat) bzw. „2025-Q1" (Quartal) */
export function periodOf(isoDate: string, granularity: Granularity): string {
  if (granularity === 'month') return isoDate.slice(0, 7)
  return `${isoDate.slice(0, 4)}-Q${Math.ceil(Number(isoDate.slice(5, 7)) / 3)}`
}

/** Alle Monate von dem des ersten bis zu dem des letzten Datums (je YYYY-MM, einschließlich), auch solche ohne Spiele. */
export function monthsBetween(firstIso: string, lastIso: string): string[] {
  const months: string[] = []
  let [y, m] = firstIso.split('-').map(Number)
  const [ly, lm] = lastIso.split('-').map(Number)
  while (y < ly || (y === ly && m <= lm)) {
    months.push(`${y}-${String(m).padStart(2, '0')}`)
    if (++m > 12) {
      m = 1
      y++
    }
  }
  return months
}

/** Alle Abschnitte vom ersten bis zum letzten Datum, auch solche ohne Spiele. */
export function periodsBetween(firstIso: string, lastIso: string, granularity: Granularity): string[] {
  return [...new Set(monthsBetween(firstIso, lastIso).map((m) => periodOf(m, granularity)))]
}

/**
 * Schnitt je Abschnitt (auf eine Nachkommastelle) und Zahl der Spiele; Abschnitte ohne Spiele fehlen. Ein Eintrag
 * mit `games` steht für so viele Spiele mit Schnitt `score` (etwa ein Spieltag eines Teams) und zählt entsprechend.
 */
export function periodAverages(
  entries: { playedOn: string; score: number; games?: number }[],
  granularity: Granularity,
): Map<string, { average: number; games: number }> {
  const sums = new Map<string, { total: number; games: number }>()
  for (const e of entries) {
    const period = periodOf(e.playedOn, granularity)
    const sum = sums.get(period) ?? { total: 0, games: 0 }
    const games = e.games ?? 1
    sum.total += e.score * games
    sum.games += games
    sums.set(period, sum)
  }
  return new Map([...sums].map(([period, sum]) => [period, { average: Math.round((sum.total / sum.games) * 10) / 10, games: sum.games }]))
}

/** Achsenbeschriftung: „2025-03" → „03.25", „2025-Q1" → „Q1/25" */
export function formatShortPeriod(period: string): string {
  const quarter = /^(\d{4})-Q(\d)$/.exec(period)
  return quarter ? `Q${quarter[2]}/${quarter[1].slice(2)}` : `${period.slice(5, 7)}.${period.slice(2, 4)}`
}

/** „2025-Q1" → „1. Quartal 2025" (Monate über formatPeriod aus gameMonths.ts) */
export function formatQuarter(period: string): string {
  return `${period.slice(6)}. Quartal ${period.slice(0, 4)}`
}
