import { useLiveStatus } from '../lib/liveUpdates.ts'

const liveLabels = {
  live: ['Live', 'Änderungen anderer Geräte erscheinen sofort.'],
  connecting: ['Verbinde …', 'Die Verbindung für Live-Updates wird aufgebaut.'],
  offline: ['Offline', 'Keine Live-Updates – Änderungen anderer Geräte erscheinen erst nach dem Neuladen.'],
} as const

/** Ob Änderungen anderer Geräte gerade live ankommen. */
export function LiveIndicator() {
  const status = useLiveStatus()
  const [label, title] = liveLabels[status]
  return (
    <span className={`chip ${status === 'live' ? 'chip--done' : 'chip--warn'}`} title={title}>
      {label}
    </span>
  )
}
