import { useSyncExternalStore } from 'react'

export type Route =
  | { name: 'games' }
  | { name: 'new-game' }
  | { name: 'game'; id: number }
  | { name: 'players' }
  | { name: 'stats' }

export function parseRoute(hash: string): Route {
  const path = hash.replace(/^#/, '') || '/'
  const game = /^\/games\/(\d+)$/.exec(path)
  if (game) return { name: 'game', id: Number(game[1]) }
  if (path === '/games/new') return { name: 'new-game' }
  if (path === '/players') return { name: 'players' }
  if (path === '/stats') return { name: 'stats' }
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
