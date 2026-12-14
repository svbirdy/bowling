import type { Game, GameMonth } from './types.ts'

/**
 * Startpunkt der Spieleliste: ein Jahr (YYYY) oder ein Monat (YYYY-MM). So steht er in der URL (?ab=2025-03);
 * die Liste zeigt dann diesen Zeitraum und alles Ältere.
 */
export type Period = string

export function isPeriod(value: string | null | undefined): value is Period {
  return !!value && /^\d{4}(-(0[1-9]|1[0-2]))?$/.test(value)
}

/** Jahr eines Zeitraums: „2025-03" → „2025" */
export const periodYear = (period: Period) => period.slice(0, 4)

/** Monat eines Zeitraums oder undefined, wenn er ein ganzes Jahr ist */
export const periodMonth = (period: Period): string | undefined => (period.length > 4 ? period : undefined)

/** Erster Tag nach dem Zeitraum (YYYY-MM-DD): die Liste zeigt Spiele vor diesem Tag. */
export function periodEnd(period: Period): string {
  const [y, m] = period.split('-').map(Number)
  if (m === undefined || m === 12) return `${y + 1}-01-01`
  return `${y}-${String(m + 1).padStart(2, '0')}-01`
}

const monthName = new Intl.DateTimeFormat('de-DE', { month: 'long' })

/** „2025-03" → „März" */
export function formatMonthName(month: string): string {
  const [y, m] = month.split('-').map(Number)
  return monthName.format(new Date(y, m - 1, 1))
}

/** „2025-03" → „März 2025", „2025" → „2025" */
export function formatPeriod(period: Period): string {
  const month = periodMonth(period)
  return month ? `${formatMonthName(month)} ${periodYear(period)}` : period
}

export interface GameYear {
  year: string
  /** Spieltage im Jahr */
  days: number
  /** Monate mit Spielen, der neueste zuerst */
  months: GameMonth[]
}

/** Monate nach Jahr gruppiert, Reihenfolge wie geliefert (neueste zuerst). */
export function groupByYear(months: GameMonth[]): GameYear[] {
  const years: GameYear[] = []
  for (const month of months) {
    const year = periodYear(month.month)
    const last = years.at(-1)
    if (last?.year === year) {
      last.months.push(month)
      last.days += month.days
    } else {
      years.push({ year, days: month.days, months: [month] })
    }
  }
  return years
}

/**
 * Kann eine Änderung an einem Spiel die Monatsübersicht ändern? Nur wenn sich Datum oder Spieler geändert haben
 * (der Spielerfilter zählt nach Spielern); ein weiterer Wurf ändert sie nicht. Ist der vorige Stand unbekannt,
 * vorsichtshalber ja.
 */
export function changesMonths(before: Game | undefined, after: Game): boolean {
  if (!before || before.playedOn !== after.playedOn) return true
  const players = (g: Game) => g.entries.map((e) => e.playerId).sort((a, b) => a - b).join(',')
  return players(before) !== players(after)
}
