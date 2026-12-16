import { describe, expect, it } from 'vitest'
import { formatQuarter, formatShortPeriod, monthsBetween, periodAverages, periodOf, periodsBetween } from './charts.ts'

describe('periodOf', () => {
  it('ordnet ein Datum Monat oder Quartal zu', () => {
    expect(periodOf('2025-03-31', 'month')).toBe('2025-03')
    expect(periodOf('2025-03-31', 'quarter')).toBe('2025-Q1')
    expect(periodOf('2025-04-01', 'quarter')).toBe('2025-Q2')
    expect(periodOf('2025-12-17', 'quarter')).toBe('2025-Q4')
  })
})

describe('monthsBetween / periodsBetween', () => {
  it('zählt alle Monate über den Jahreswechsel, auch leere', () => {
    expect(monthsBetween('2024-11-20', '2025-02-03')).toEqual(['2024-11', '2024-12', '2025-01', '2025-02'])
  })
  it('liefert einen Abschnitt, wenn Anfang und Ende darin liegen', () => {
    expect(periodsBetween('2025-03-05', '2025-03-26', 'month')).toEqual(['2025-03'])
    expect(periodsBetween('2025-01-05', '2025-03-26', 'quarter')).toEqual(['2025-Q1'])
  })
  it('zählt Quartale über Jahre, auch leere', () => {
    expect(periodsBetween('2024-12-01', '2025-07-01', 'quarter')).toEqual(['2024-Q4', '2025-Q1', '2025-Q2', '2025-Q3'])
  })
})

describe('periodAverages', () => {
  const entries = [
    { playedOn: '2025-03-05', score: 100 },
    { playedOn: '2025-03-26', score: 151 },
    { playedOn: '2025-05-07', score: 180 },
  ]
  it('mittelt je Monat und zählt die Spiele', () => {
    expect([...periodAverages(entries, 'month')]).toEqual([
      ['2025-03', { average: 125.5, games: 2 }],
      ['2025-05', { average: 180, games: 1 }],
    ])
  })
  it('gewichtet Einträge, die für mehrere Spiele stehen', () => {
    const days = [
      { playedOn: '2025-03-05', score: 120, games: 3 },
      { playedOn: '2025-03-26', score: 160, games: 1 },
    ]
    expect(periodAverages(days, 'month').get('2025-03')).toEqual({ average: 130, games: 4 })
  })
  it('mittelt je Quartal', () => {
    expect([...periodAverages(entries, 'quarter')]).toEqual([
      ['2025-Q1', { average: 125.5, games: 2 }],
      ['2025-Q2', { average: 180, games: 1 }],
    ])
  })
})

describe('Beschriftung', () => {
  it('kürzt Monate und Quartale für die Achse', () => {
    expect(formatShortPeriod('2025-03')).toBe('03.25')
    expect(formatShortPeriod('2025-Q1')).toBe('Q1/25')
  })
  it('schreibt Quartale für den Tooltip aus', () => {
    expect(formatQuarter('2025-Q3')).toBe('3. Quartal 2025')
  })
})
