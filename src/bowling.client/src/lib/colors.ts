/**
 * Alle Farben der App an einer Stelle. Nirgends sonst stehen Farbwerte: colors.test.ts prüft das, prüft die
 * Kontraste nach WCAG 2.2 AA (in beiden Farbschemata) und vergleicht die Oberflächenfarben mit den CSS-Variablen in
 * index.css.
 */

/** Farbschema der Oberfläche. Die Einstellung „System“ (siehe theme.ts) löst sich in eines der beiden auf. */
export type Theme = 'light' | 'dark'

/**
 * Farben der Oberfläche im hellen Schema. index.css führt sie als CSS-Variablen im :root-Block (aus `navy2` wird
 * `--navy-2`); dort stehen sie doppelt, damit die Seite schon vor dem ersten Skript richtig gefärbt ist. Der Test hält
 * beide gleich.
 */
export const UI = {
  /** Kopfleiste, Hauptschaltflächen, Frame-Nummern: Fläche unter onDark */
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
  /** Links, Spares, kräftige Rahmen und Markierungen auf Karten */
  accent: '#1f3263',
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

/** Dieselben Tokens im dunklen Schema; index.css führt sie im Block `:root[data-theme='dark']`. */
export const UI_DARK: Record<UiToken, string> = {
  navy: '#22376a',
  navy2: '#2e4a8c',
  amber: '#fca311',
  amberSoft: '#3b2a0c',
  amberText: '#ffc062',
  bg: '#0f1420',
  surface: '#1a2130',
  onDark: '#ffffff',
  accent: '#9cbcff',
  border: '#323c50',
  text: '#e6e9f0',
  muted: '#9ea7b8',
  danger: '#ff7d70',
  dangerSoft: '#3a1d1b',
  success: '#4fc98f',
  successSoft: '#12301f',
  empty: '#2b3344',
}

/** Oberflächenfarben je Schema */
export const UI_THEMES: Record<Theme, Record<UiToken, string>> = { light: UI, dark: UI_DARK }

/** CSS-Variable zu einem Token: `navy2` → `--navy-2`, `amberSoft` → `--amber-soft`. */
export const cssVar = (token: UiToken) => `--${token.replace(/([A-Z]|\d+)/g, '-$1').toLowerCase()}`

/** Farben der Diagramme in einem Schema. Komponenten holen sie über useChartColors() aus theme.ts. */
export interface ChartPalette {
  /**
   * Kategorische Farben für Spieler, in fester Reihenfolge (auf Farbenblindheit geprüft). Jede erreicht auf Karten
   * mindestens 3:1, wie WCAG 1.4.11 es für Grafiken verlangt. Ein Spieler bekommt einen Platz und behält ihn – Farben
   * werden nie neu verteilt. Beide Schemata haben gleich viele Plätze (MAX_SERIES).
   */
  series: readonly string[]
  /** Anwesenheit: 1, 2 und 3+ Spiele an einem Abend */
  attendance: readonly string[]
  /** Beschriftungen und Achsen */
  label: string
  /** Kräftige Beschriftung, z. B. Spielernamen an der Achse */
  labelStrong: string
  tooltip: string
  /** Dezente Gitterlinien */
  grid: string
  /** Gitter im Netzdiagramm */
  radarGrid: string
  /** Hervorgehobene Nulllinie */
  zeroLine: string
  /** Rand um Punkte und Balkensegmente, trennt sie vom Nachbarn (Farbe der Karte) */
  separator: string
  /** Vergleichswert der ganzen Gruppe (gestrichelt) */
  group: string
  /** Offene Frames in der Frame-Analyse */
  open: string
  /** Über bzw. unter dem Vergleichswert, vorne bzw. hinten im Duell */
  ahead: string
  behind: string
  /** Spannweite (schlechtestes bis bestes Spiel) im Spielervergleich */
  range: string
  rangeHover: string
  /** Schnitt-Markierung im Spieler- und Teamvergleich */
  average: string
}

const SERIES_LIGHT = ['#257de0', '#eb6a26', '#00a582', '#cb8200', '#db6e9b', '#008a17', '#6a4ce2', '#ec4647'] as const

/** Plätze für Spielerfarben, in beiden Schemata gleich */
export const MAX_SERIES = SERIES_LIGHT.length

export const CHART_THEMES: Record<Theme, ChartPalette> = {
  light: {
    series: SERIES_LIGHT,
    attendance: ['#338ced', '#1b64be', '#143f7a'],
    label: UI.muted,
    labelStrong: UI.text,
    tooltip: UI.navy,
    grid: '#e9ecf2',
    radarGrid: '#e4e7ec',
    zeroLine: '#98a2b3',
    separator: UI.surface,
    group: '#8993a3',
    open: '#8d9199',
    ahead: '#338ced',
    behind: '#ec6061',
    range: '#6195cd',
    rangeHover: '#4f86c6',
    average: UI.navy,
  },
  dark: {
    // Wie im hellen Schema, nur das Violett heller: Auf dunklen Karten erreicht es sonst keine 3:1.
    series: ['#257de0', '#eb6a26', '#00a582', '#cb8200', '#db6e9b', '#008a17', '#8f7af0', '#ec4647'],
    // Auf dunklem Grund heißt „mehr“ heller.
    attendance: ['#338ced', '#6fb0f5', '#b3d6fb'],
    label: UI_DARK.muted,
    labelStrong: UI_DARK.text,
    tooltip: '#060a12',
    grid: '#283143',
    radarGrid: '#2c3547',
    zeroLine: '#5d687d',
    separator: UI_DARK.surface,
    group: '#8993a3',
    open: '#8d9199',
    ahead: '#338ced',
    behind: '#ec6061',
    range: '#6195cd',
    rangeHover: '#7aa8da',
    average: UI_DARK.text,
  },
}

/**
 * Zweipolige Skala für den direkten Vergleich, je von schwach nach deutlich. In beiden Schemata gleich: Jede Zelle
 * bringt ihre eigene, lesbare Schriftfarbe mit.
 */
export const DUEL = {
  ahead: ['#cce3fd', '#84b9f3', '#338ced', '#1b64be'],
  behind: ['#fbd3d3', '#f4a0a0', '#ec6061', '#c42f30'],
  even: '#efefef',
  /** Schrift auf den hellen Stufen bzw. auf der dunkelsten Stufe */
  text: UI.text,
  textOnDark: UI.onDark,
} as const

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
