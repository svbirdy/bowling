/**
 * Alle Farben der App an einer Stelle. Nirgends sonst stehen Farbwerte: colors.test.ts prüft das, prüft die
 * Kontraste nach WCAG 2.2 AA und vergleicht die Oberflächenfarben mit den CSS-Variablen in index.css.
 */

/**
 * Farben der Oberfläche. index.css führt sie als CSS-Variablen im :root-Block (aus `navy2` wird `--navy-2`); dort
 * stehen sie doppelt, damit die Seite schon vor dem ersten Skript richtig gefärbt ist. Der Test hält beide gleich.
 */
export const UI = {
  navy: '#14213d',
  navy2: '#1f3263',
  amber: '#fca311',
  amberSoft: '#fff3dc',
  /** Text auf amberSoft (Chips „am Zug“, Hinweise) */
  amberText: '#8a5300',
  bg: '#f4f5f8',
  surface: '#ffffff',
  /** Text und Symbole auf dunklem Grund (Kopfleiste, Schaltflächen) */
  onDark: '#ffffff',
  border: '#dde1ea',
  text: '#1b1f2a',
  muted: '#667085',
  danger: '#c0392b',
  dangerSoft: '#fdecea',
  success: '#17744a',
  successSoft: '#e6f6ee',
  /** Leeres Feld, z. B. „nicht da“ in der Anwesenheit */
  empty: '#efefef',
} as const

export type UiToken = keyof typeof UI

/** CSS-Variable zu einem Token: `navy2` → `--navy-2`, `amberSoft` → `--amber-soft`. */
export const cssVar = (token: UiToken) => `--${token.replace(/([A-Z]|\d+)/g, '-$1').toLowerCase()}`

/**
 * Kategorische Farben für Spieler in Diagrammen, in fester Reihenfolge (auf Farbenblindheit geprüft). Jede
 * erreicht auf Karten (Weiß) mindestens 3:1, wie WCAG 1.4.11 es für Grafiken verlangt.
 * Ein Spieler bekommt einen Platz und behält ihn – Farben werden nie neu verteilt.
 */
export const SERIES_COLORS = ['#257de0', '#eb6a26', '#00a582', '#cb8200', '#db6e9b', '#008a17', '#6a4ce2', '#ec4647'] as const

/** Weitere Farben in Diagrammen */
export const CHART = {
  /** Beschriftungen und Achsen */
  label: UI.muted,
  /** Kräftige Beschriftung, z. B. Spielernamen an der Achse */
  labelStrong: UI.text,
  tooltip: UI.navy,
  /** Dezente Gitterlinien */
  grid: '#e9ecf2',
  /** Gitter im Netzdiagramm */
  radarGrid: '#e4e7ec',
  /** Hervorgehobene Nulllinie */
  zeroLine: '#98a2b3',
  /** Rand um Punkte und Balkensegmente, trennt sie vom Nachbarn */
  separator: UI.surface,
  /** Vergleichswert der ganzen Gruppe (gestrichelt) */
  group: '#8993a3',
  /** Offene Frames in der Frame-Analyse */
  open: '#8d9199',
  /** Über bzw. unter dem Vergleichswert, vorne bzw. hinten im Duell */
  ahead: '#338ced',
  behind: '#ec6061',
  /** Spannweite (schlechtestes bis bestes Spiel) im Spielervergleich */
  range: '#6195cd',
  rangeHover: '#4f86c6',
  /** Schnitt-Markierung im Spieler- und Teamvergleich */
  average: UI.navy,
} as const

/** Zweipolige Skala für den direkten Vergleich, je von schwach nach deutlich. */
export const DUEL = {
  ahead: ['#cce3fd', '#84b9f3', '#338ced', '#1b64be'],
  behind: ['#fbd3d3', '#f4a0a0', '#ec6061', '#c42f30'],
  even: '#efefef',
  /** Schrift auf den hellen Stufen bzw. auf der dunkelsten Stufe */
  text: UI.text,
  textOnDark: UI.onDark,
} as const

/** Anwesenheit: 1, 2 und 3+ Spiele an einem Abend */
export const ATTENDANCE_SHADES = ['#338ced', '#1b64be', '#143f7a'] as const

/** Relative Leuchtdichte einer Farbe #rrggbb nach WCAG 2.2. */
export function relativeLuminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** Kontrastverhältnis zweier Farben nach WCAG 2.2, zwischen 1 und 21. */
export function contrastRatio(a: string, b: string): number {
  const [light, dark] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x)
  return (light + 0.05) / (dark + 0.05)
}

/** Die Schriftfarbe mit dem höheren Kontrast auf `background`. */
export function readableText(background: string, dark: string, light: string): string {
  return contrastRatio(background, dark) >= contrastRatio(background, light) ? dark : light
}
