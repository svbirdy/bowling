import { resolveRange } from './dateRange.ts'
import type { Player } from './types.ts'

export interface PlayersByActivity<P> {
  /** Haben seit `since` gespielt */
  active: P[]
  /** Länger nicht oder noch nie gespielt */
  inactive: P[]
}

/**
 * Teilt Spieler in aktive und länger nicht gespielte, Reihenfolge wie geliefert. Über viele Jahre sammeln sich
 * ausgeschiedene Spieler an; in Auswahllisten stehen die aktiven dann vorne.
 * @param since erster Tag, der als aktiv zählt (YYYY-MM-DD); ohne Angabe die letzten 12 Monate
 */
export function splitByActivity<P extends Pick<Player, 'lastPlayedOn'>>(
  players: P[],
  since: string = resolveRange('12m').from!,
): PlayersByActivity<P> {
  const active: P[] = []
  const inactive: P[] = []
  for (const p of players) (p.lastPlayedOn !== null && p.lastPlayedOn >= since ? active : inactive).push(p)
  return { active, inactive }
}
