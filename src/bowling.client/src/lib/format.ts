const dateFormat = new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' })
const numberFormat = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 })

/** ISO-Datum (YYYY-MM-DD) → „Mo., 14.12.2026" */
export function formatDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number)
  return dateFormat.format(new Date(y, m - 1, d))
}

export function formatNumber(value: number | null | undefined): string {
  return value === null || value === undefined ? '–' : numberFormat.format(value)
}

/** Heutiges Datum in lokaler Zeit als YYYY-MM-DD. */
export function today(): string {
  const now = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

const percentFormat = new Intl.NumberFormat('de-DE', { style: 'percent', maximumFractionDigits: 0 })

/** Anteil 0–1 → „42 %" */
export function formatPercent(value: number): string {
  return percentFormat.format(value)
}
