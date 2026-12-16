import { formatNumber } from './format.ts'
import type { ScoreHistoryEntry } from './types.ts'
import { pushTo } from './group.ts'

/** So viele der letzten Spiele bilden die aktuelle Form. */
export const FORM_WINDOW = 5
/** Mindestens so viele frühere Spiele braucht es als Vergleich. */
export const FORM_MIN_BEFORE = 3
/**
 * Ab diesem Abstand (Punkte) gilt die Form als steigend oder fallend. Einzelne Spiele schwanken um ±30 Punkte;
 * kleinere Unterschiede im Schnitt von fünf Spielen sind meist Zufall.
 */
export const FORM_THRESHOLD = 8

export type FormTrend = 'up' | 'flat' | 'down'

export interface Form {
  trend: FormTrend
  /** Schnitt der letzten FORM_WINDOW Spiele */
  recent: number
  /** Schnitt aller Spiele davor (im Zeitraum) */
  before: number
  /** recent − before, auf eine Nachkommastelle gerundet */
  diff: number
  beforeGames: number
}

const round1 = (v: number) => Math.round(v * 10) / 10
const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length

/** Form aus chronologisch sortierten Ergebnissen; null, wenn es zu wenige Spiele gibt. */
export function computeForm(scores: number[]): Form | null {
  if (scores.length < FORM_WINDOW + FORM_MIN_BEFORE) return null
  const before = mean(scores.slice(0, -FORM_WINDOW))
  const recent = mean(scores.slice(-FORM_WINDOW))
  const diff = round1(recent - before)
  const trend: FormTrend = diff >= FORM_THRESHOLD ? 'up' : diff <= -FORM_THRESHOLD ? 'down' : 'flat'
  return { trend, recent: round1(recent), before: round1(before), diff, beforeGames: scores.length - FORM_WINDOW }
}

/** Form je Spieler aus der (chronologischen) Ergebnis-Historie. */
export function formByPlayer(history: ScoreHistoryEntry[]): Map<number, Form | null> {
  const scores = new Map<number, number[]>()
  for (const e of history) pushTo(scores, e.playerId, e.score)
  return new Map([...scores].map(([id, s]) => [id, computeForm(s)]))
}

export const FORM_LABELS: Record<FormTrend, string> = { up: 'steigend', flat: 'gleichbleibend', down: 'fallend' }

/** Erklärung der Form für Tooltips und Hinweise. */
export function describeForm(form: Form | null): string {
  if (!form) return `Form erst ab ${FORM_WINDOW + FORM_MIN_BEFORE} Spielen im Zeitraum`
  return (
    `Form ${FORM_LABELS[form.trend]}: Schnitt der letzten ${FORM_WINDOW} Spiele ${formatNumber(form.recent)} ` +
    `gegenüber ${formatNumber(form.before)} in den ${form.beforeGames} Spielen davor ` +
    `(steigend/fallend ab ±${FORM_THRESHOLD} Punkten)`
  )
}
