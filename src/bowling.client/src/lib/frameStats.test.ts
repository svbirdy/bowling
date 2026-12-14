import { describe, expect, it } from 'vitest'
import { combineFrameStats, summarizeFrames } from './frameStats.ts'
import type { PlayerFrameStats } from './types.ts'

const stats = (over: Partial<PlayerFrameStats>): PlayerFrameStats => ({
  playerId: 1,
  playerName: 'Anna',
  games: 1,
  frames: Array.from({ length: 10 }, (_, i) => ({ number: i + 1, scoreSum: 0, strikes: 0, spares: 0, open: 1 })),
  firstBallCounts: Array(11).fill(0),
  strikes: 0,
  strikeChances: 10,
  spares: 0,
  spareChances: 10,
  ...over,
})

describe('summarizeFrames', () => {
  it('Strike-Quote: Strikes je Strike-Chance inkl. Bonuswürfe (300er = 100 %)', () => {
    const perfect = stats({
      frames: Array.from({ length: 10 }, (_, i) => ({ number: i + 1, scoreSum: 30, strikes: 1, spares: 0, open: 0 })),
      strikes: 12,
      strikeChances: 12,
      spareChances: 0,
    })
    expect(summarizeFrames(perfect).strikeRate).toBe(1)
  })

  it('Strike-Quote zählt die Bonuswürfe im 10. Frame mit', () => {
    // 9 offene Frames + X X X im 10. → 3 von 12
    expect(summarizeFrames(stats({ strikes: 3, strikeChances: 12 })).strikeRate).toBe(0.25)
  })

  it('Spare-Quote: Spares je Spare-Chance, ohne Chancen 0', () => {
    expect(summarizeFrames(stats({ spares: 4, spareChances: 10 })).spareConversion).toBe(0.4)
    expect(summarizeFrames(stats({ spares: 0, spareChances: 0 })).spareConversion).toBe(0)
  })
})

describe('combineFrameStats', () => {
  it('summiert die Rohwerte der Quoten über alle Spieler', () => {
    const all = combineFrameStats([
      stats({ strikes: 12, strikeChances: 12, spares: 0, spareChances: 0 }),
      stats({ playerId: 2, strikes: 0, strikeChances: 10, spares: 5, spareChances: 10 }),
    ])
    expect(all).toMatchObject({ strikes: 12, strikeChances: 22, spares: 5, spareChances: 10 })
    expect(summarizeFrames(all).strikeRate).toBeCloseTo(12 / 22)
  })
})
