/** Vordefinierte Zeiträume für die Statistik; der Schlüssel steht in der URL (?zeitraum=…). */
export const RANGE_PRESETS = [
  { key: 'alles', label: 'Alles' },
  { key: '3m', label: 'Letzte 3 Monate' },
  { key: '6m', label: 'Letzte 6 Monate' },
  { key: '12m', label: 'Letzte 12 Monate' },
  { key: 'jahr', label: 'Dieses Jahr' },
  { key: 'vorjahr', label: 'Letztes Jahr' },
] as const

export type RangeKey = (typeof RANGE_PRESETS)[number]['key']

export const DEFAULT_RANGE: RangeKey = 'alles'

/** Zeitraum als ISO-Daten (YYYY-MM-DD); fehlende Grenze = offen. */
export interface DateRange {
  from?: string
  to?: string
}

export function isRangeKey(value: string | null | undefined): value is RangeKey {
  return RANGE_PRESETS.some((p) => p.key === value)
}

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** Rechnet einen vordefinierten Zeitraum relativ zu <paramref name="today"/> in konkrete Daten um. */
export function resolveRange(key: RangeKey, today = new Date()): DateRange {
  const year = today.getFullYear()
  const monthsBack = (n: number) => {
    const d = new Date(year, today.getMonth() - n, today.getDate() + 1)
    return iso(d)
  }

  switch (key) {
    case '3m':
      return { from: monthsBack(3) }
    case '6m':
      return { from: monthsBack(6) }
    case '12m':
      return { from: monthsBack(12) }
    case 'jahr':
      return { from: `${year}-01-01` }
    case 'vorjahr':
      return { from: `${year - 1}-01-01`, to: `${year - 1}-12-31` }
    default:
      return {}
  }
}

/** Query-String für die API (z. B. "?from=2026-09-15"), leer ohne Grenzen. */
export function rangeQuery(range: DateRange): string {
  const params = new URLSearchParams()
  if (range.from) params.set('from', range.from)
  if (range.to) params.set('to', range.to)
  const q = params.toString()
  return q ? `?${q}` : ''
}
