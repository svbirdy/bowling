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
