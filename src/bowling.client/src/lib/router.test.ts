import { describe, expect, it } from 'vitest'
import { gamesHref, parseRoute, playerHref, statsHref } from './router.ts'

describe('Adressen ohne #', () => {
  it('liefert Links als Pfad', () => {
    expect(gamesHref(3)).toBe('/games?spieler=3')
    expect(playerHref(7, '2019')).toBe('/players/7?zeitraum=2019')
    expect(statsHref('teams', 'alles')).toBe('/stats/teams')
  })

  it('erkennt die Startseite und übergeht einen abschließenden Schrägstrich', () => {
    expect(parseRoute('/')).toEqual({ name: 'games' })
    expect(parseRoute('')).toEqual({ name: 'games' })
    expect(parseRoute('/players/')).toEqual({ name: 'players' })
    expect(parseRoute('/stats/duels/?zeitraum=12m')).toEqual({ name: 'stats', tab: 'duels', range: '12m' })
  })

  it('versteht auch alte Adressen mit #', () => {
    expect(parseRoute('#/players/3')).toEqual({ name: 'player', id: 3, range: 'alles' })
  })
})
