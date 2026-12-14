import { CHART, SERIES_COLORS } from './colors.ts'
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
Chart.defaults.color = CHART.label
Chart.defaults.borderColor = CHART.grid
Chart.defaults.plugins.tooltip.backgroundColor = CHART.tooltip
Chart.defaults.plugins.tooltip.padding = 10
Chart.defaults.plugins.tooltip.cornerRadius = 8
Chart.defaults.plugins.legend.labels.usePointStyle = true
Chart.defaults.plugins.legend.labels.boxHeight = 8

export { SERIES_COLORS }

export const MAX_SERIES = SERIES_COLORS.length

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
