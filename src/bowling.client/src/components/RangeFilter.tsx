import { RANGE_PRESETS, type DateRange, type RangeKey } from '../lib/dateRange.ts'
import { formatDate } from '../lib/format.ts'
import { navigate } from '../lib/router.ts'

interface Props {
  value: RangeKey
  dates: DateRange
  /** Link für einen anderen Zeitraum auf derselben Seite */
  hrefFor: (range: RangeKey) => string
}

/** Auswahl des Zeitraums; der Zeitraum steht in der URL, damit Links ihn behalten. */
export function RangeFilter({ value, dates, hrefFor }: Props) {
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
