import { describe, expect, it } from 'vitest'
import { isNewerStamp, mergeDrafts, type Draft, type Participant } from './gameDraft.ts'

const p = (playerId: number, ...rolls: number[]): Participant => ({ playerId, name: `Spieler ${playerId}`, rolls, framesBehind: 0 })
const draft = (participants: Participant[], extra: Partial<Draft> = {}): Draft => ({
  playedOn: '2026-12-17',
  location: 'Bahn 3',
  notes: '',
  participants,
  ...extra,
})

describe('mergeDrafts', () => {
  const base = draft([p(1, 10), p(2, 3, 4)])

  it('übernimmt Würfe verschiedener Spieler von beiden Geräten', () => {
    const mine = draft([p(1, 10, 5), p(2, 3, 4)])
    const theirs = draft([p(1, 10), p(2, 3, 4, 7)])
    expect(mergeDrafts(base, mine, theirs)?.participants).toEqual([p(1, 10, 5), p(2, 3, 4, 7)])
  })

  it('nimmt bei denselben Würfen die weiter fortgeschrittene Fassung', () => {
    const mine = draft([p(1, 10, 5), p(2, 3, 4)])
    const theirs = draft([p(1, 10, 5, 2), p(2, 3, 4)])
    expect(mergeDrafts(base, mine, theirs)?.participants[0].rolls).toEqual([10, 5, 2])
    expect(mergeDrafts(base, theirs, mine)?.participants[0].rolls).toEqual([10, 5, 2])
  })

  it('übernimmt, dass ein Spieler auf einem Gerät reihum mitspielt', () => {
    const late = (framesBehind: number) => ({ ...p(3), framesBehind })
    const theirs = draft([p(1, 10), p(2, 3, 4), late(2)])
    expect(mergeDrafts(base, draft([p(1, 10, 5), p(2, 3, 4)]), theirs)?.participants[2]).toEqual(late(2))
    const withLate = draft([p(1, 10), p(2, 3, 4), late(2)])
    expect(mergeDrafts(withLate, draft([p(1, 10, 5), p(2, 3, 4), late(2)]), draft([p(1, 10), p(2, 3, 4), late(0)]))?.participants[2]).toEqual(late(0))
    expect(mergeDrafts(withLate, draft([p(1, 10), p(2, 3, 4), late(1)]), draft([p(1, 10), p(2, 3, 4), late(0)]))).toBeNull()
  })

  it('meldet verschiedene Würfe desselben Spielers als Konflikt', () => {
    expect(mergeDrafts(base, draft([p(1, 10, 5), p(2, 3, 4)]), draft([p(1, 10, 6), p(2, 3, 4)]))).toBeNull()
  })

  it('meldet Rückgängig gegen einen neuen Wurf als Konflikt', () => {
    expect(mergeDrafts(base, draft([p(1), p(2, 3, 4)]), draft([p(1, 10, 6), p(2, 3, 4)]))).toBeNull()
  })

  it('führt neue und entfernte Spieler zusammen', () => {
    const mine = draft([p(1, 10), p(2, 3, 4), p(3)])
    const theirs = draft([p(1, 10), p(4, 9)])
    expect(mergeDrafts(base, mine, theirs)?.participants.map((x) => x.playerId)).toEqual([1, 4, 3])
  })

  it('entfernt keinen Spieler, dessen Würfe das andere Gerät geändert hat', () => {
    expect(mergeDrafts(base, draft([p(1, 10, 1), p(2, 3, 4)]), draft([p(2, 3, 4)]))).toBeNull()
  })

  it('führt Angaben zusammen und behält die eigene Eingabe samt Leerzeichen', () => {
    const merged = mergeDrafts(base, draft(base.participants, { notes: 'Toll ' }), draft(base.participants, { location: 'Bahn 4' }))
    expect(merged).toMatchObject({ notes: 'Toll ', location: 'Bahn 4' })
  })

  it('meldet verschieden geänderte Notizen als Konflikt', () => {
    expect(mergeDrafts(base, draft(base.participants, { notes: 'a' }), draft(base.participants, { notes: 'b' }))).toBeNull()
  })

  it('übernimmt Namen vom Server', () => {
    const theirs = draft([{ ...p(1, 10), name: 'Neu' }, p(2, 3, 4)])
    expect(mergeDrafts(base, draft([p(1, 10, 2), p(2, 3, 4)]), theirs)?.participants[0]).toEqual({ playerId: 1, name: 'Neu', rolls: [10, 2], framesBehind: 0 })
  })
})

describe('isNewerStamp', () => {
  it('vergleicht auf 100 ns genau', () => {
    expect(isNewerStamp('2026-12-17T10:00:00.0000001', '2026-12-17T10:00:00')).toBe(true)
    expect(isNewerStamp('2026-12-17T10:00:00', '2026-12-17T10:00:00.0000001')).toBe(false)
    expect(isNewerStamp('2026-12-17T10:00:00.12', '2026-12-17T10:00:00.1234567')).toBe(false)
    expect(isNewerStamp('2026-12-17T10:00:01Z', '2026-12-17T10:00:00.9999999')).toBe(true)
    expect(isNewerStamp('2026-12-17T10:00:00.5', '2026-12-17T10:00:00.5')).toBe(false)
  })

  it('ohne bekannten Stand ist alles neuer, ohne Stand nichts', () => {
    expect(isNewerStamp('2026-12-17T10:00:00', null)).toBe(true)
    expect(isNewerStamp(null, '2026-12-17T10:00:00')).toBe(false)
  })
})

describe('mergeDrafts ohne eigene Änderungen', () => {
  it('übernimmt den Stand des anderen Geräts, behält aber gerade getippte Leerzeichen', () => {
    const base = draft([p(1)], { notes: 'Toll ' })
    const theirs = draft([p(1, 4)], { notes: 'Toll' })
    expect(mergeDrafts(base, base, theirs)).toEqual(draft([p(1, 4)], { notes: 'Toll ' }))
  })
})
