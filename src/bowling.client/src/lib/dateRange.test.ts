import { describe, expect, it } from 'vitest'
import { isRangeKey, resolveRange } from './dateRange.ts'
import { parseRoute, statsHref } from './router.ts'

describe('Zeitraum: einzelne Jahre', () => {
  it('erkennt Jahre und vordefinierte Zeiträume, sonst nichts', () => {
    expect(isRangeKey('2019')).toBe(true)
    expect(isRangeKey('vorjahr')).toBe(true)
    expect(isRangeKey('19')).toBe(false)
    expect(isRangeKey('2019-03')).toBe(false)
    expect(isRangeKey(null)).toBe(false)
  })

  it('umfasst das ganze Kalenderjahr', () => {
    expect(resolveRange('2019')).toEqual({ from: '2019-01-01', to: '2019-12-31' })
  })

  it('steht in der URL und wird von dort gelesen', () => {
    expect(statsHref('overview', '2019')).toBe('#/stats?zeitraum=2019')
    expect(parseRoute('#/stats/duels?zeitraum=2019')).toEqual({ name: 'stats', tab: 'duels', range: '2019' })
    expect(parseRoute('#/players/3?zeitraum=2019')).toEqual({ name: 'player', id: 3, range: '2019' })
  })
})
