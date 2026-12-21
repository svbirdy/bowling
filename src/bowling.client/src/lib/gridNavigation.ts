/**
 * Tastatur in großen Tabellen voller Links (Anwesenheitskalender): Die Tabelle ist ein einziger Tabstopp, innerhalb
 * wechseln die Pfeiltasten von Link zu Link („roving tabindex“). Sonst müsste man sich mit Tab durch über tausend Links
 * arbeiten, um hinter die Tabelle zu kommen.
 *
 * Verwendung: jedes Ziel bekommt data-grid-row und data-grid-col (Zeile und Spalte, Zahlen) und tabIndex={-1}; die
 * Tabelle bekommt ref={rovingGrid}. Lücken (Zellen ohne Link) werden übersprungen.
 */

export interface GridCell {
  row: number
  col: number
}

const GRID_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'])

/** Tasten, die das Raster selbst behandelt */
export const isGridKey = (key: string) => GRID_KEYS.has(key)

/**
 * Ziel einer Taste: Stelle in `cells` oder -1, wenn es in dieser Richtung keins gibt. Pfeile gehen zum nächsten Ziel in
 * Zeile bzw. Spalte, Pos1/Ende an Anfang und Ende der Zeile, mit Strg an Anfang und Ende der ganzen Tabelle.
 */
export function gridTarget(cells: readonly GridCell[], from: GridCell, key: string, ctrl = false): number {
  const byRow = (a: GridCell, b: GridCell) => a.row - b.row || a.col - b.col
  let match: (c: GridCell) => boolean
  // kleiner = besser
  let order: (a: GridCell, b: GridCell) => number
  switch (key) {
    case 'ArrowRight':
      match = (c) => c.row === from.row && c.col > from.col
      order = (a, b) => a.col - b.col
      break
    case 'ArrowLeft':
      match = (c) => c.row === from.row && c.col < from.col
      order = (a, b) => b.col - a.col
      break
    case 'ArrowDown':
      match = (c) => c.col === from.col && c.row > from.row
      order = (a, b) => a.row - b.row
      break
    case 'ArrowUp':
      match = (c) => c.col === from.col && c.row < from.row
      order = (a, b) => b.row - a.row
      break
    case 'Home':
      match = ctrl ? () => true : (c) => c.row === from.row
      order = byRow
      break
    case 'End':
      match = ctrl ? () => true : (c) => c.row === from.row
      order = (a, b) => byRow(b, a)
      break
    default:
      return -1
  }
  let best = -1
  cells.forEach((c, i) => {
    if (match(c) && (best < 0 || order(c, cells[best]) < 0)) best = i
  })
  return best
}

const TARGET = '[data-grid-row]'
const ACTIVE = '[data-grid-row][tabindex="0"]'

const position = (el: HTMLElement): GridCell => ({ row: Number(el.dataset.gridRow), col: Number(el.dataset.gridCol) })

/**
 * Ref-Callback für die Tabelle (stabil, auf Modulebene: React ruft ihn nur beim Ein- und Aushängen). tabIndex wird
 * direkt im DOM umgesetzt, nicht über React: Sonst zeichnete jeder Tastendruck die ganze Tabelle neu.
 */
export function rovingGrid(root: HTMLElement | null): (() => void) | undefined {
  if (!root) return

  const activate = (el: HTMLElement) => {
    for (const other of root.querySelectorAll<HTMLElement>(ACTIVE)) if (other !== el) other.tabIndex = -1
    el.tabIndex = 0
  }
  // Genau ein Tabstopp, auch wenn die Zeilen wechseln (Suche, anderes Jahr) und der bisherige verschwindet.
  const ensureStop = () => {
    if (root.querySelector(ACTIVE)) return
    const first = root.querySelector<HTMLElement>(TARGET)
    if (first) first.tabIndex = 0
  }
  const targetOf = (e: Event) => {
    const el = (e.target as Element | null)?.closest?.(TARGET)
    return el instanceof HTMLElement && root.contains(el) ? el : null
  }

  // Auch per Maus oder Screenreader erreichte Ziele werden zum Tabstopp: Tab zurück in die Tabelle landet dort.
  const onFocus = (e: FocusEvent) => {
    const el = targetOf(e)
    if (el) activate(el)
  }
  const onKey = (e: KeyboardEvent) => {
    if (e.altKey || e.metaKey || e.shiftKey || !isGridKey(e.key)) return
    const el = targetOf(e)
    if (!el) return
    e.preventDefault()
    const all = [...root.querySelectorAll<HTMLElement>(TARGET)]
    const i = gridTarget(all.map(position), position(el), e.key, e.ctrlKey)
    if (i < 0) return
    activate(all[i])
    all[i].focus({ preventScroll: true })
    reveal(all[i])
  }

  ensureStop()
  const observer = new MutationObserver(ensureStop)
  observer.observe(root, { childList: true, subtree: true })
  root.addEventListener('focusin', onFocus)
  root.addEventListener('keydown', onKey)
  return () => {
    observer.disconnect()
    root.removeEventListener('focusin', onFocus)
    root.removeEventListener('keydown', onKey)
  }
}

/** Ziel ins Bild holen, auch unter einer fixierten ersten Spalte (Namen) hervor. */
function reveal(el: HTMLElement) {
  el.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  const cell = el.closest('td, th')
  const sticky = (cell?.parentElement as HTMLTableRowElement | null)?.cells[0]
  if (!cell || !sticky || sticky === cell || getComputedStyle(sticky).position !== 'sticky') return
  const covered = sticky.getBoundingClientRect().right - cell.getBoundingClientRect().left
  const scroller = el.closest('table')?.parentElement
  if (covered > 0 && scroller) scroller.scrollLeft -= covered
}
