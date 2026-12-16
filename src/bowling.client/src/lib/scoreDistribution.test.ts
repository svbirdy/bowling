import { describe, expect, it } from 'vitest'
import { summarize } from './scoreDistribution.ts'

/** Bisherige Rechnung: sortieren und die Mitte nehmen */
function sortedMedian(scores: number[]) {
  const sorted = [...scores].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

describe('summarize', () => {
  it('ermittelt den Median wie durch Sortieren, bei gerader und ungerader Anzahl', () => {
    let seed = 3
    const next = () => (seed = (seed * 48271) % 2147483647) / 2147483647
    for (const n of [1, 2, 3, 10, 101, 1000]) {
      const scores = Array.from({ length: n }, () => Math.floor(next() * 301))
      expect(summarize(scores, 0, 31).median).toBe(sortedMedian(scores))
    }
    expect(summarize([0, 300], 0, 31).median).toBe(150)
  })

  it('zählt je Klasse und rechnet den Schnitt', () => {
    const s = summarize([95, 100, 109, 110, 300], 90, 22)
    expect(s.counts.slice(0, 3)).toEqual([1, 2, 1])
    expect(s.counts[21]).toBe(1)
    expect(s.games).toBe(5)
    expect(s.average).toBeCloseTo(142.8)
  })

  it('kommt ohne Ergebnisse aus', () => {
    const s = summarize([], 0, 3)
    expect(s).toMatchObject({ games: 0, average: 0, counts: [0, 0, 0] })
    expect(s.median).toBeNaN()
  })
})
