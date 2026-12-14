import { useSyncExternalStore } from 'react'

export type StatsTab = 'overview' | 'frames' | 'teams' | 'profile' | 'records' | 'duels'

export type Route =
  | { name: 'games' }
  | { name: 'new-game' }
  | { name: 'game'; id: number }
  | { name: 'players' }
  | { name: 'stats'; tab: StatsTab }

export function parseRoute(hash: string): Route {
  const path = hash.replace(/^#/, '') || '/'
  const game = /^\/games\/(\d+)$/.exec(path)
  if (game) return { name: 'game', id: Number(game[1]) }
  if (path === '/games/new') return { name: 'new-game' }
  if (path === '/players') return { name: 'players' }
  if (path === '/stats') return { name: 'stats', tab: 'overview' }
  if (path === '/stats/frames') return { name: 'stats', tab: 'frames' }
  if (path === '/stats/teams') return { name: 'stats', tab: 'teams' }
  if (path === '/stats/profile') return { name: 'stats', tab: 'profile' }
  if (path === '/stats/records') return { name: 'stats', tab: 'records' }
  if (path === '/stats/duels') return { name: 'stats', tab: 'duels' }
  return { name: 'games' }
}

function subscribe(onChange: () => void) {
  window.addEventListener('hashchange', onChange)
  return () => window.removeEventListener('hashchange', onChange)
}

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash)
  return parseRoute(hash)
}

export function navigate(path: string) {
  window.location.hash = path
}
