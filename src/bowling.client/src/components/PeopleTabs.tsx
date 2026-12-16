/**
 * Reiter zwischen Spielern und Teams, wie die Reiter der Statistik. Beide sind eigene Seiten mit eigener Adresse; die
 * Kopfleiste zeigt für beide „Spieler“.
 */
export function PeopleTabs({ current }: { current: 'players' | 'teams' }) {
  return (
    <nav className="segmented" aria-label="Spieler oder Teams">
      <a href="/players" aria-current={current === 'players' ? 'page' : undefined}>
        Spieler
      </a>
      <a href="/teams" aria-current={current === 'teams' ? 'page' : undefined}>
        Teams
      </a>
    </nav>
  )
}
