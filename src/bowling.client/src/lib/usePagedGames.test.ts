import { describe, expect, it } from 'vitest'
import type { Game } from './types.ts'
import { mergeGame } from './usePagedGames.ts'

const game = (id: number, playedOn: string, playerIds: number[] = [1]): Game => ({
  id,
  playedOn,
  location: null,
  notes: null,
  createdAtUtc: '2026-01-01T00:00:00Z',
  updatedAtUtc: '2026-01-01T00:00:00Z',
  entries: playerIds.map((playerId, position) => ({
    playerId,
    playerName: `Spieler ${playerId}`,
    position,
    rolls: [],
    score: 0,
    isComplete: false,
    strikes: 0,
    spares: 0,
    framesBehind: 0,
  })),
})

const ids = (games: Game[]) => games.map((g) => g.id)

describe('mergeGame', () => {
  const loaded = [game(4, '2026-03-02'), game(3, '2026-03-02'), game(2, '2026-03-01')]

  it('fügt ein neues Spiel sortiert ein: neuester Tag zuerst, im Tag die höhere ID zuerst', () => {
    expect(ids(mergeGame(loaded, game(5, '2026-03-02'), undefined, null))).toEqual([5, 4, 3, 2])
    expect(ids(mergeGame(loaded, game(6, '2026-03-05'), undefined, null))).toEqual([6, 4, 3, 2])
  })

  it('ersetzt ein geändertes Spiel und verschiebt es bei geändertem Datum', () => {
    const changed = { ...game(3, '2026-03-02'), notes: 'neu' }
    const merged = mergeGame(loaded, changed, undefined, null)
    expect(ids(merged)).toEqual([4, 3, 2])
    expect(merged[1].notes).toBe('neu')

    expect(ids(mergeGame(loaded, game(2, '2026-03-03'), undefined, null))).toEqual([2, 4, 3])
  })

  it('lässt Spiele vor dem geladenen Bereich weg – sie kommen mit der nächsten Seite', () => {
    expect(mergeGame(loaded, game(1, '2026-02-28'), undefined, '2026-03-01')).toBe(loaded)
    expect(ids(mergeGame(loaded, game(7, '2026-03-01'), undefined, '2026-03-01'))).toEqual([4, 3, 7, 2])
    // Ins Ältere verschoben: verschwindet aus der Liste
    expect(ids(mergeGame(loaded, game(3, '2026-02-01'), undefined, '2026-03-01'))).toEqual([4, 2])
  })

  it('lässt Spiele ab dem Startpunkt weg, wenn die Liste bei einem Monat beginnt', () => {
    expect(mergeGame(loaded, game(9, '2026-04-01'), undefined, null, '2026-04-01')).toBe(loaded)
    expect(ids(mergeGame(loaded, game(9, '2026-03-31'), undefined, null, '2026-04-01'))).toEqual([9, 4, 3, 2])
    // Aus dem Monat heraus nach vorn verschoben: verschwindet aus der Liste
    expect(ids(mergeGame(loaded, game(4, '2026-05-01'), undefined, null, '2026-04-01'))).toEqual([3, 2])
  })

  it('beachtet den Spielerfilter', () => {
    expect(mergeGame(loaded, game(8, '2026-03-02', [2]), 1, null)).toBe(loaded)
    // Spieler aus dem Spiel entfernt: Spiel fällt aus der gefilterten Liste
    expect(ids(mergeGame(loaded, game(4, '2026-03-02', [2]), 1, null))).toEqual([3, 2])
  })
})
