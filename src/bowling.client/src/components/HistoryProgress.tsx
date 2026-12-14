import type { ScoreHistoryState } from '../lib/useScoreHistory.ts'

/** Hinweis, solange die Ergebnis-Historie (seitenweise) erstmals geladen wird. */
export function HistoryProgress({ history }: { history: ScoreHistoryState }) {
  if (!history.loading || history.data || history.error) return null
  return (
    <p className="muted" role="status">
      Lade Ergebnisse …{history.loaded > 0 && ` ${history.loaded.toLocaleString('de-DE')} bisher`}
    </p>
  )
}
