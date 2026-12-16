import { describe, expect, it } from 'vitest'
import { matchesName, normalizeName, visibleItems } from './playerSearch.ts'

describe('matchesName', () => {
  it('ignoriert Groß/Klein, Akzente und Sonderformen', () => {
    expect(normalizeName('Ben Weiß')).toBe('ben weiss')
    expect(matchesName('Ben Weiß', 'weiss')).toBe(true)
    expect(matchesName('Ivana Popović', 'popovic')).toBe(true)
    expect(matchesName('Aylin Yılmaz', 'yilmaz')).toBe(true)
  })

  it('verlangt jedes Wort der Suche, in beliebiger Reihenfolge', () => {
    expect(matchesName('Anna Müller', 'mül an')).toBe(true)
    expect(matchesName('Anna Müller', 'anna schmidt')).toBe(false)
    expect(matchesName('Anna Müller', '   ')).toBe(true)
  })
})

describe('visibleItems', () => {
  const names = ['Anna', 'Bernd', 'Carla', 'Dieter', 'Emil', 'Frieda']
  const id = (n: string) => n

  it('zeigt ohne Suche die Ausgewählten und die ersten übrigen', () => {
    const v = visibleItems(names, id, (n) => n === 'Frieda', '', false, 2)
    expect(v.items).toEqual(['Anna', 'Bernd', 'Frieda'])
    expect(v.hidden).toBe(3)
    expect(v.matches).toBe(6)
    expect(v.first).toBe('Anna')
  })

  it('behält Ausgewählte sichtbar, die nicht zur Suche passen', () => {
    const v = visibleItems(names, id, (n) => n === 'Anna', 'ie', false, 1)
    expect(v.items).toEqual(['Anna', 'Dieter'])
    expect(v.matches).toBe(2)
    expect(v.hidden).toBe(1)
    expect(v.first).toBe('Dieter')
  })

  it('zeigt auf Wunsch alle Treffer', () => {
    const v = visibleItems(names, id, () => false, '', true, 2)
    expect(v.items).toEqual(names)
    expect(v.hidden).toBe(0)
  })

  it('meldet, wenn nichts passt', () => {
    const v = visibleItems(names, id, () => false, 'xyz', false)
    expect(v.items).toEqual([])
    expect(v.matches).toBe(0)
    expect(v.first).toBeUndefined()
  })
})
