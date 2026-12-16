import { useMemo } from 'react'
import { api } from '../lib/api.ts'
import { isYearRange, RANGE_PRESETS, type DateRange, type RangeKey } from '../lib/dateRange.ts'
import { formatDate } from '../lib/format.ts'
import { groupByYear } from '../lib/gameMonths.ts'
import { navigate } from '../lib/router.ts'
import { useAsync } from '../lib/useAsync.ts'

interface Props {
  value: RangeKey
  dates: DateRange
  /** Link für einen anderen Zeitraum auf derselben Seite */
  hrefFor: (range: RangeKey) => string
}

/**
 * Auswahl des Zeitraums; der Zeitraum steht in der URL, damit Links ihn behalten. Neben den festen Zeiträumen ist
 * jedes Jahr mit Spielen wählbar, damit sich auch nach vielen Jahren ein bestimmtes Jahr auswerten lässt.
 */
export function RangeFilter({ value, dates, hrefFor }: Props) {
  const months = useAsync(() => api.games.months(), [])
  const years = useMemo(() => {
    const list = months.data ? groupByYear(months.data).map((y) => y.year) : []
    // Ein Jahr aus der URL bleibt wählbar, auch wenn (noch) keine Spiele dafür bekannt sind.
    if (isYearRange(value) && !list.includes(value)) list.push(value)
    return list.sort((a, b) => b.localeCompare(a))
  }, [months.data, value])

  return (
    <div className="range-filter">
      <label className="range-filter__label" htmlFor="stats-range">
        Zeitraum
      </label>
      <select id="stats-range" value={value} onChange={(e) => navigate(hrefFor(e.target.value as RangeKey))}>
        {RANGE_PRESETS.map((p) => (
          <option key={p.key} value={p.key}>
            {p.label}
          </option>
        ))}
        {years.length > 0 && (
          <optgroup label="Einzelne Jahre">
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </optgroup>
        )}
      </select>
      <span className="muted small">{describeRange(dates)} · nur abgeschlossene Spiele</span>
    </div>
  )
}

function describeRange({ from, to }: DateRange): string {
  if (from && to) return `${formatDate(from)} – ${formatDate(to)}`
  if (from) return `seit ${formatDate(from)}`
  if (to) return `bis ${formatDate(to)}`
  return 'alle Spiele'
}
