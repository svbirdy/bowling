import { describe, expect, it } from 'vitest'
import { scoreGame } from './scoring.ts'
import { framesBehindOnJoin, nextUp } from './turn.ts'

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

/** Drei Frames (3, 4) gespielt */
const threeFrames = [3, 4, 3, 4, 3, 4]
const late = (rolls: number[], framesBehind: number) => ({ playerId: 9, state: scoreGame(rolls), framesBehind })

describe('nextUp mit einem Spieler, der dazugekommen ist', () => {
  it('ohne Versatz holt er seine fehlenden Frames zuerst nach', () => {
    const others = players(threeFrames, threeFrames)
    expect(nextUp([...others, late([], 0)])).toBe(9)
    expect(nextUp([...others, late([3, 4, 3, 4], 0)])).toBe(9)
    expect(nextUp([...others, late(threeFrames, 0)])).toBe(1)
  })

  it('reihum mitgespielt wirft er je Runde einen Frame, als Letzter', () => {
    expect(nextUp([...players(threeFrames, threeFrames), late([], 3)])).toBe(1)
    expect(nextUp([...players([...threeFrames, 3, 4], threeFrames), late([], 3)])).toBe(2)
    expect(nextUp([...players([...threeFrames, 3, 4], [...threeFrames, 3, 4]), late([], 3)])).toBe(9)
    expect(nextUp([...players([...threeFrames, 3, 4], [...threeFrames, 3, 4]), late([3, 4], 3)])).toBe(1)
  })

  it('reihum mitgespielt wirft er den Rest, wenn die anderen fertig sind', () => {
    const done = Array<number>(20).fill(0)
    const sevenFrames = [...threeFrames, ...threeFrames, 3, 4]
    // Runde 9 noch offen (5 eigene Frames + 3), dann Runde 10: erst der Spieler mit Frame 10
    expect(nextUp([...players(done.slice(0, 18), done), late(sevenFrames.slice(0, 10), 3)])).toBe(9)
    expect(nextUp([...players(done.slice(0, 18), done), late(sevenFrames.slice(0, 12), 3)])).toBe(1)
    expect(nextUp([...players(done.slice(0, 18), done), late(sevenFrames, 3)])).toBe(1)
    expect(nextUp([...players(done, done), late(sevenFrames, 3)])).toBe(9)
  })
})

describe('framesBehindOnJoin', () => {
  it('vor dem ersten fertigen Frame liegt niemand zurück', () => {
    expect(framesBehindOnJoin([])).toBe(0)
    expect(framesBehindOnJoin(players([], []))).toBe(0)
    expect(framesBehindOnJoin(players([3], []))).toBe(0)
  })

  it('so viele Runden, wie gespielt sind', () => {
    expect(framesBehindOnJoin(players(threeFrames, threeFrames))).toBe(3)
  })

  it('in einer laufenden Runde spielt er sie als Letzter mit', () => {
    expect(framesBehindOnJoin(players([...threeFrames, 3, 4], threeFrames))).toBe(3)
    expect(framesBehindOnJoin(players([...threeFrames, 3, 4], [...threeFrames, 3]))).toBe(3)
  })

  it('zählt den Versatz anderer, die schon reihum mitspielen', () => {
    expect(framesBehindOnJoin([...players(threeFrames), late([3, 4], 2)])).toBe(3)
  })

  it('höchstens 9', () => {
    const done = Array<number>(20).fill(0)
    expect(framesBehindOnJoin(players(done, done.slice(0, 18)))).toBe(9)
    expect(framesBehindOnJoin(players(done, done))).toBe(9)
  })
})
