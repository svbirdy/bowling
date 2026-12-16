import { resolveRange } from './dateRange.ts'
import type { Player } from './types.ts'

export interface PlayersByActivity<P> {
  /** Haben seit `since` gespielt */
  active: P[]
  /** Länger nicht oder noch nie gespielt */
  inactive: P[]
}

/** Erster Tag, ab dem ein Spieler als aktiv gilt: heute vor 12 Monaten */
export const activeSince = () => resolveRange('12m').from!

/** Hat seit `since` gespielt? */
export const isActive = (player: Pick<Player, 'lastPlayedOn'>, since: string = activeSince()) =>
  player.lastPlayedOn !== null && player.lastPlayedOn >= since

/**
 * Teilt Spieler in aktive und länger nicht gespielte, Reihenfolge wie geliefert. Über viele Jahre sammeln sich
 * ausgeschiedene Spieler an; in Auswahllisten stehen die aktiven dann vorne.
 * @param since erster Tag, der als aktiv zählt (YYYY-MM-DD); ohne Angabe die letzten 12 Monate
 */
export function splitByActivity<P extends Pick<Player, 'lastPlayedOn'>>(
  players: P[],
  since: string = activeSince(),
): PlayersByActivity<P> {
  const active: P[] = []
  const inactive: P[] = []
  for (const p of players) (isActive(p, since) ? active : inactive).push(p)
  return { active, inactive }
}
