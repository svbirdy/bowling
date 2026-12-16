/**
 * Suche und gekürzte Listen für Spielerauswahlen. Bei wenigen Spielern zeigt die Oberfläche alle Schalter; ab
 * SEARCH_FROM gibt es ein Suchfeld, und ohne Suche erscheinen nur die ausgewählten und die ersten SHOWN übrigen
 * (in der Reihenfolge des Aufrufers, z. B. die aktivsten zuerst).
 */

/** Ab so vielen Einträgen: Suchfeld und gekürzte Liste */
export const SEARCH_FROM = 16

/** So viele nicht ausgewählte Einträge zeigt die gekürzte Liste */
export const SHOWN = 12

/** Für den Vergleich: ohne Groß/Klein, Akzente und Sonderformen (ß = ss, ı = i). */
export function normalizeName(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLocaleLowerCase('de')
    .replaceAll('ß', 'ss')
    .replaceAll('ı', 'i')
}

/** Passt der Name zur Suche? Jedes Wort der Suche muss irgendwo im Namen vorkommen. */
export function matchesName(name: string, query: string): boolean {
  const words = normalizeName(query).split(/\s+/).filter(Boolean)
  if (words.length === 0) return true
  const normalized = normalizeName(name)
  return words.every((w) => normalized.includes(w))
}

export interface VisibleItems<T> {
  /** anzuzeigen, in der ursprünglichen Reihenfolge */
  items: T[]
  /** Treffer der Suche (ohne Suche: alle) */
  matches: number
  /** Treffer, die die gekürzte Liste nicht zeigt */
  hidden: number
  /** erster Treffer, der noch nicht ausgewählt ist (für Enter im Suchfeld) */
  first: T | undefined
}

/**
 * Welche Einträge eine Auswahl zeigt. Ausgewählte bleiben immer sichtbar, auch wenn sie nicht zur Suche passen, damit
 * man sie wieder abwählen kann.
 */
export function visibleItems<T>(
  items: readonly T[],
  name: (item: T) => string,
  isSelected: (item: T) => boolean,
  query: string,
  showAll: boolean,
  limit = SHOWN,
): VisibleItems<T> {
  let shown = 0
  let matches = 0
  let hidden = 0
  let first: T | undefined
  const result: T[] = []
  for (const item of items) {
    const selected = isSelected(item)
    const match = matchesName(name(item), query)
    if (match) matches++
    if (match && !selected && first === undefined) first = item
    if (selected) {
      result.push(item)
    } else if (match) {
      if (showAll || shown < limit) {
        result.push(item)
        shown++
      } else {
        hidden++
      }
    }
  }
  return { items: result, matches, hidden, first }
}
