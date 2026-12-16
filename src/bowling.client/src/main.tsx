import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { startLiveUpdates } from './lib/liveUpdates.ts'
import { interceptLinks, upgradeHashUrl } from './lib/router.ts'

// Adressen ohne # (/players/3): alte Lesezeichen umstellen, Links innerhalb der App ohne Neuladen öffnen.
upgradeHashUrl()
interceptLinks()

// Änderungen anderer Geräte (Spiele, Spieler, Teams) kommen über /api/events herein.
startLiveUpdates()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
