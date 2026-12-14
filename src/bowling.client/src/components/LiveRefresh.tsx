import { Fragment, useEffect, useState, type ReactNode } from 'react'
import { changesResults, useDataChanges } from '../lib/liveUpdates.ts'

/** Bei automatischer Aktualisierung: so lange auf weitere Ergebnisse warten, damit nicht mehrfach kurz hintereinander geladen wird. */
const AUTO_REFRESH_DELAY_MS = 1500

interface Props {
  /**
   * Bei neuen Ergebnissen selbst neu laden (z. B. der laufende Spielabend), statt nur darauf hinzuweisen.
   * Sonst erscheint ein Hinweis mit „Aktualisieren“: Diagramme springen nicht unvermittelt, aufwendige Auswertungen
   * werden nicht bei jedem Ergebnis neu berechnet.
   */
  auto?: boolean
  children: ReactNode
}

/**
 * Für Auswertungsseiten: Haben andere Geräte Ergebnisse geändert, wird der Inhalt neu aufgebaut und lädt dabei alle
 * Daten neu. Die Ansicht (Tab, Zeitraum) steht in der URL und bleibt erhalten.
 */
export function LiveRefresh({ auto = false, children }: Props) {
  const [epoch, setEpoch] = useState(0)
  const [stale, setStale] = useState(false)

  const refresh = () => {
    setStale(false)
    setEpoch((e) => e + 1)
  }

  useDataChanges((change) => {
    // Entwicklung: Ein `resync` heißt hier fast immer, dass dotnet watch das Backend neu gestartet oder per Hot Reload
    // geändert hat. Dann gleich mit dem neuen Backend-Code laden, ohne Hinweis auf „ein anderes Gerät“.
    if (import.meta.env.DEV && change.source === 'resync') refresh()
    else if (changesResults(change)) setStale(true)
  })

  useEffect(() => {
    if (!auto || !stale) return
    const timer = setTimeout(refresh, AUTO_REFRESH_DELAY_MS)
    return () => clearTimeout(timer)
  }, [auto, stale])

  return (
    <>
      {stale && !auto && (
        <div className="live-notice" role="status">
          <span>Neue Ergebnisse von einem anderen Gerät.</span>
          <button type="button" className="button button--primary" onClick={refresh}>
            Aktualisieren
          </button>
        </div>
      )}
      <Fragment key={epoch}>{children}</Fragment>
    </>
  )
}
