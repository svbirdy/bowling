import { useEffect, useRef } from 'react'
import { LiveIndicator } from './components/LiveIndicator.tsx'
import { LiveRefresh } from './components/LiveRefresh.tsx'
import { NetworkBadge } from './components/NetworkBadge.tsx'
import { ThemeSelect } from './components/ThemeSelect.tsx'
import { api } from './lib/api.ts'
import { useRoute, type Route } from './lib/router.ts'
import { useAsync } from './lib/useAsync.ts'
import { GameEditorPage } from './pages/GameEditorPage.tsx'
import { GamesPage } from './pages/GamesPage.tsx'
import { PlayerPage } from './pages/PlayerPage.tsx'
import { PlayersPage } from './pages/PlayersPage.tsx'
import { StatsPage } from './pages/StatsPage.tsx'
import { TeamsPage } from './pages/TeamsPage.tsx'

const navItems: { href: string; label: string; active: (r: Route) => boolean }[] = [
  { href: '/games', label: 'Spiele', active: (r) => r.name === 'games' || r.name === 'game' },
  { href: '/games/new', label: 'Neues Spiel', active: (r) => r.name === 'new-game' },
  { href: '/players', label: 'Spieler', active: (r) => r.name === 'players' || r.name === 'player' || r.name === 'teams' },
  { href: '/stats', label: 'Statistik', active: (r) => r.name === 'stats' },
]

function Page({ route }: { route: Route }) {
  switch (route.name) {
    case 'new-game':
      return <GameEditorPage key="new" />
    case 'game':
      return <GameEditorPage key={route.id} gameId={route.id} />
    case 'players':
      return <PlayersPage />
    case 'teams':
      return <TeamsPage />
    case 'player':
      return (
        <LiveRefresh key={route.id}>
          <PlayerPage playerId={route.id} range={route.range} />
        </LiveRefresh>
      )
    case 'stats':
      // Der Spielabend wird am Abend selbst verfolgt: dort neue Ergebnisse sofort zeigen.
      return (
        <LiveRefresh auto={route.tab === 'evenings'}>
          <StatsPage tab={route.tab} range={route.range} year={route.year} team={route.team} />
        </LiveRefresh>
      )
    default:
      return <GamesPage playerId={route.playerId} period={route.period} />
  }
}

export default function App() {
  const route = useRoute()
  const info = useAsync(() => api.info(), [])
  const topbar = useRef<HTMLElement>(null)

  // Die fixierte Kopfleiste kann umbrechen: Ihre tatsächliche Höhe an die klebenden Elemente darunter weitergeben.
  useEffect(() => {
    const el = topbar.current
    if (!el) return
    const observer = new ResizeObserver(() => {
      document.documentElement.style.setProperty('--topbar-h', `${el.offsetHeight}px`)
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  return (
    <div className="app">
      <header className="topbar" ref={topbar}>
        <a className="brand" href="/games">
          <img className="brand__logo" src="/logo.svg" alt="BHDQ Bowling World" width={56} height={41} />
          <span className="brand__text">Bowling</span>
        </a>
        <nav className="nav">
          {navItems.map((item) => (
            <a key={item.href} href={item.href} className={item.active(route) ? 'nav__link nav__link--active' : 'nav__link'}>
              {item.label}
            </a>
          ))}
        </nav>
        <div className="topbar__live">
          <LiveIndicator />
          <ThemeSelect />
        </div>
      </header>
      <main className="content">
        {info.error && <div className="alert">Backend nicht erreichbar: {info.error.message}</div>}
        <Page route={route} />
      </main>
      <footer className="footer">
        <NetworkBadge info={info.data} />
      </footer>
    </div>
  )
}
