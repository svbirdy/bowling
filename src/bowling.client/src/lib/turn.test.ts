import { describe, expect, it } from 'vitest'
import { scoreGame } from './scoring.ts'
import { nextUp } from './turn.ts'

const players = (...rolls: number[][]) => rolls.map((r, i) => ({ playerId: i + 1, state: scoreGame(r) }))

describe('nextUp', () => {
  it('beginnt beim ersten Spieler', () => {
    expect(nextUp(players([], [], []))).toBe(1)
  })

  it('reihum: nach dem Frame des ersten ist der zweite dran', () => {
    expect(nextUp(players([10], [], []))).toBe(2)
    expect(nextUp(players([10], [3, 4], []))).toBe(3)
    expect(nextUp(players([10], [3, 4], [5, 5]))).toBe(1)
  })

  it('bleibt beim Spieler, dessen Frame begonnen ist', () => {
    expect(nextUp(players([10], [3], []))).toBe(2)
    // ohne automatischen Wechsel: der dritte hat seinen Frame schon begonnen
    expect(nextUp(players([10, 2, 3], [3, 4], [5]))).toBe(3)
  })

  it('überspringt fertige Spieler', () => {
    const perfect = Array<number>(12).fill(10)
    expect(nextUp(players(perfect, Array<number>(18).fill(0)))).toBe(2)
    expect(nextUp(players(perfect, Array<number>(20).fill(0)))).toBeNull()
  })

  it('ohne Spieler: niemand', () => {
    expect(nextUp([])).toBeNull()
  })
})
