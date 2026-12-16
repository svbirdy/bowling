import { describe, expect, it } from 'vitest'
import { splitByActivity } from './activePlayers.ts'

describe('splitByActivity', () => {
  const players = [
    { name: 'Anna', lastPlayedOn: '2026-12-09' },
    { name: 'Bernd', lastPlayedOn: '2019-03-06' },
    { name: 'Carla', lastPlayedOn: null },
    { name: 'Dieter', lastPlayedOn: '2025-12-17' },
  ]

  it('trennt nach dem letzten Spiel, Reihenfolge bleibt', () => {
    const { active, inactive } = splitByActivity(players, '2025-12-17')
    expect(active.map((p) => p.name)).toEqual(['Anna', 'Dieter'])
    expect(inactive.map((p) => p.name)).toEqual(['Bernd', 'Carla'])
  })
})
