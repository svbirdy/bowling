import { describe, expect, it } from 'vitest'
import { groupGameDays, isRunning } from './gameDays.ts'
import type { Game, GameEntry } from './types.ts'

const entry = (playerId: number, score: number, isComplete = true): GameEntry => ({
  playerId,
  playerName: `Spieler ${playerId}`,
  position: playerId,
  rolls: [],
  score,
  isComplete,
  strikes: 0,
  spares: 0,
  framesBehind: 0,
})

const game = (id: number, playedOn: string, entries: GameEntry[], location: string | null = null): Game => ({
  id,
  playedOn,
  location,
  notes: null,
  createdAtUtc: '',
  updatedAtUtc: '',
  entries,
})

describe('groupGameDays', () => {
  it('gruppiert nach Datum, neuester Tag zuerst, Spiele innerhalb des Tages aufsteigend nummeriert', () => {
    const days = groupGameDays([
      game(3, '2026-12-10', [entry(1, 150)]),
      game(2, '2026-12-10', [entry(1, 140)]),
      game(1, '2026-12-03', [entry(1, 130)]),
    ])
    expect(days.map((d) => d.date)).toEqual(['2026-12-10', '2026-12-03'])
    expect(days[0].games.map((g) => [g.game.id, g.number])).toEqual([
      [2, 1],
      [3, 2],
    ])
  })

  it('ermittelt den Tagessieger nach Schnitt, Gleichstand teilt sich den Sieg', () => {
    const [day] = groupGameDays([
      game(1, '2026-12-10', [entry(1, 150), entry(2, 120), entry(3, 150)]),
      game(2, '2026-12-10', [entry(1, 130), entry(2, 140), entry(3, 130)]),
    ])
    expect(day.winners.map((w) => w.id).sort()).toEqual([1, 3])
    expect(day.average).toBe(136.7)
  })

  it('kennt keinen Sieger bei nur einem Spieler und zählt laufende Ergebnisse nicht', () => {
    const [day] = groupGameDays([game(1, '2026-12-10', [entry(1, 150), entry(2, 200, false)])])
    expect(day.winners).toEqual([])
    expect(day.average).toBe(150)
  })

  it('listet jeden Ort nur einmal', () => {
    const [day] = groupGameDays([
      game(1, '2026-12-10', [entry(1, 150)], 'Bahn 3'),
      game(2, '2026-12-10', [entry(1, 150)], ' Bahn 3 '),
      game(3, '2026-12-10', [entry(1, 150)], 'Bahn 4'),
    ])
    expect(day.locations).toEqual(['Bahn 3', 'Bahn 4'])
  })
})

describe('isRunning', () => {
  it('erkennt Spiele mit unfertigen Einträgen', () => {
    expect(isRunning(game(1, '2026-12-10', [entry(1, 150), entry(2, 40, false)]))).toBe(true)
    expect(isRunning(game(1, '2026-12-10', [entry(1, 150)]))).toBe(false)
  })
})
