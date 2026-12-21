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

  it('merkt sich das Jahr der Anwesenheit, nur dort', () => {
    expect(statsHref('attendance', '12m', { year: '2024' })).toBe('/stats/attendance?zeitraum=12m&jahr=2024')
    expect(statsHref('attendance', 'alles', { year: '2024' })).toBe('/stats/attendance?jahr=2024')
    expect(statsHref('duels', 'alles', { year: '2024', team: 3 })).toBe('/stats/duels')
    expect(parseRoute('/stats/attendance?jahr=2024')).toEqual({ name: 'stats', tab: 'attendance', range: 'alles', year: '2024' })
    expect(parseRoute('/stats/attendance?jahr=24')).toEqual({ name: 'stats', tab: 'attendance', range: 'alles' })
    expect(parseRoute('/stats/duels?jahr=2024')).toEqual({ name: 'stats', tab: 'duels', range: 'alles' })
  })

  it('merkt sich das Team der Anwesenheit, auch „ohne Team“', () => {
    expect(statsHref('attendance', 'alles', { year: '2024', team: 3 })).toBe('/stats/attendance?jahr=2024&team=3')
    expect(statsHref('attendance', 'alles', { team: 'none' })).toBe('/stats/attendance?team=ohne')
    expect(parseRoute('/stats/attendance?team=3')).toEqual({ name: 'stats', tab: 'attendance', range: 'alles', team: 3 })
    expect(parseRoute('/stats/attendance?team=ohne')).toEqual({ name: 'stats', tab: 'attendance', range: 'alles', team: 'none' })
    expect(parseRoute('/stats/attendance?team=0')).toEqual({ name: 'stats', tab: 'attendance', range: 'alles' })
    expect(parseRoute('/stats/attendance?team=x')).toEqual({ name: 'stats', tab: 'attendance', range: 'alles' })
  })

  it('versteht auch alte Adressen mit #', () => {
    expect(parseRoute('#/players/3')).toEqual({ name: 'player', id: 3, range: 'alles' })
  })
})
