import { useLiveStatus } from '../lib/liveUpdates.ts'
import type { Info } from '../lib/types.ts'

const liveLabels = {
  live: ['Live', 'Änderungen anderer Geräte erscheinen sofort.'],
  connecting: ['Verbinde …', 'Die Verbindung für Live-Updates wird aufgebaut.'],
  offline: ['Offline', 'Keine Live-Updates – Änderungen anderer Geräte erscheinen erst nach dem Neuladen.'],
} as const

/** Ob Änderungen anderer Geräte gerade live ankommen. */
function LiveIndicator() {
  const status = useLiveStatus()
  const [label, title] = liveLabels[status]
  return (
    <span className={`chip ${status === 'live' ? 'chip--done' : 'chip--warn'}`} title={title}>
      {label}
    </span>
  )
}

/** Zeigt, unter welcher Adresse (Rechnername + Port) die App im Netzwerk erreichbar ist. */
export function NetworkBadge({ info }: { info: Info | undefined }) {
  // Im Debug-Modus läuft das Frontend über den Vite-Dev-Server, sonst über ASP.NET Core.
  const url = import.meta.env.DEV ? __DEV_NETWORK_URL__ : info?.url
  if (!url) return null
  const mode = import.meta.env.DEV ? 'Debug' : info?.environment === 'Production' ? 'Produktiv' : info?.environment

  return (
    <div className="network">
      <span className={`chip ${import.meta.env.DEV ? 'chip--live' : 'chip--done'}`}>{mode}</span>
      <span>
        Im Netzwerk erreichbar unter{' '}
        <a href={url} title={info?.ipAddresses.length ? `IP: ${info.ipAddresses.join(', ')}` : undefined}>
          {url}
        </a>
      </span>
      {info && <span className="muted small">Rechner {info.hostName} · {info.framework}</span>}
      <LiveIndicator />
    </div>
  )
}
