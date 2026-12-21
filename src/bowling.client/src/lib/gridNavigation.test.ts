import { describe, expect, it } from 'vitest'
import { gridTarget, type GridCell } from './gridNavigation.ts'

/**
 * Raster mit Lücken (· = kein Link):
 *   Zeile 0:  0 1 · 3
 *   Zeile 1:  0 · · 3
 *   Zeile 2:  · 1 2 3
 */
const cells: GridCell[] = [
  { row: 0, col: 0 },
  { row: 0, col: 1 },
  { row: 0, col: 3 },
  { row: 1, col: 0 },
  { row: 1, col: 3 },
  { row: 2, col: 1 },
  { row: 2, col: 2 },
  { row: 2, col: 3 },
]
const at = (row: number, col: number) => cells.findIndex((c) => c.row === row && c.col === col)

describe('Pfeiltasten im Raster', () => {
  it('springt in der Zeile zum nächsten Link und über Lücken', () => {
    expect(gridTarget(cells, { row: 0, col: 1 }, 'ArrowRight')).toBe(at(0, 3))
    expect(gridTarget(cells, { row: 1, col: 3 }, 'ArrowLeft')).toBe(at(1, 0))
  })

  it('springt in der Spalte zur nächsten Zeile mit Link', () => {
    expect(gridTarget(cells, { row: 0, col: 1 }, 'ArrowDown')).toBe(at(2, 1))
    expect(gridTarget(cells, { row: 2, col: 3 }, 'ArrowUp')).toBe(at(1, 3))
  })

  it('bleibt am Rand stehen', () => {
    expect(gridTarget(cells, { row: 0, col: 3 }, 'ArrowRight')).toBe(-1)
    expect(gridTarget(cells, { row: 0, col: 0 }, 'ArrowUp')).toBe(-1)
    expect(gridTarget(cells, { row: 1, col: 0 }, 'ArrowDown')).toBe(-1)
  })

  it('Pos1 und Ende: Anfang und Ende der Zeile, mit Strg der Tabelle', () => {
    expect(gridTarget(cells, { row: 2, col: 3 }, 'Home')).toBe(at(2, 1))
    expect(gridTarget(cells, { row: 0, col: 0 }, 'End')).toBe(at(0, 3))
    expect(gridTarget(cells, { row: 2, col: 3 }, 'Home', true)).toBe(at(0, 0))
    expect(gridTarget(cells, { row: 0, col: 0 }, 'End', true)).toBe(at(2, 3))
  })

  it('übergeht andere Tasten', () => {
    expect(gridTarget(cells, { row: 0, col: 0 }, 'Enter')).toBe(-1)
  })
})
