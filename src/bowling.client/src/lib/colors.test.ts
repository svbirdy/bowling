/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { CHART_THEMES, contrastRatio, cssVar, DUEL, MAX_SERIES, UI, UI_THEMES, type Theme, type UiToken } from './colors.ts'
import { duelColor } from './headToHead.ts'

/** WCAG 2.2 AA: normaler Text (1.4.3) und Grafiken/Bedienelemente (1.4.11). */
const TEXT = 4.5
const GRAPHIC = 3

/** Farbe `token` mit Deckkraft `alpha` über `background`, wie color-mix(in srgb, …, transparent) sie zeigt. */
function blend(token: string, alpha: number, background: string): string {
  const channel = (hex: string, i: number) => parseInt(hex.slice(i, i + 2), 16)
  return `#${[1, 3, 5]
    .map((i) => Math.round(channel(token, i) * alpha + channel(background, i) * (1 - alpha)))
    .map((c) => c.toString(16).padStart(2, '0'))
    .join('')}`
}

// Vitest liefert CSS-Importe leer aus, daher direkt von der Platte.
const css = readFileSync(new URL('../index.css', import.meta.url), 'utf8')
const rootBlocks: Record<Theme, string> = {
  light: /:root\s*\{([^}]*)\}/.exec(css)![1],
  dark: /:root\[data-theme='dark'\]\s*\{([^}]*)\}/.exec(css)![1],
}
const cssWithoutRoot = css.replace(rootBlocks.light, '').replace(rootBlocks.dark, '')
const THEMES: Theme[] = ['light', 'dark']
const sources = import.meta.glob<string>(['../**/*.{ts,tsx}', '!../**/*.test.ts', '!../lib/colors.ts'], {
  query: '?raw',
  import: 'default',
  eager: true,
})

describe('Farben stehen nur in colors.ts', () => {
  it.each(THEMES)('index.css spiegelt alle Oberflächenfarben (%s)', (theme) => {
    const declared = Object.fromEntries(
      [...rootBlocks[theme].matchAll(/(--[\w-]+):\s*(#[0-9a-f]{6})\s*;/gi)].map((m) => [m[1], m[2].toLowerCase()]),
    )
    const expected = Object.fromEntries(Object.entries(UI_THEMES[theme]).map(([token, value]) => [cssVar(token as UiToken), value]))
    expect(declared).toEqual(expected)
  })

  it('beide Schemata kennen dieselben Tokens und gleich viele Spielerfarben', () => {
    expect(Object.keys(UI_THEMES.dark).sort()).toEqual(Object.keys(UI).sort())
    for (const theme of THEMES) {
      expect(CHART_THEMES[theme].series).toHaveLength(MAX_SERIES)
      expect(new Set(CHART_THEMES[theme].series).size, 'keine Farbe doppelt').toBe(MAX_SERIES)
    }
  })

  it('index.css nutzt außerhalb von :root nur Variablen', () => {
    const literals = cssWithoutRoot.match(/#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?)\(|:\s*(?:white|black)\b/gi) ?? []
    expect(literals).toEqual([])
  })

  it('der übrige Code enthält keine Farbwerte', () => {
    const found = Object.entries(sources).flatMap(([file, code]) =>
      (code.match(/['"`]#[0-9a-f]{3,8}['"`]|\b(?:rgba?|hsla?)\(/gi) ?? []).map((m) => `${file}: ${m}`),
    )
    expect(found).toEqual([])
  })
})

describe.each(THEMES)('Kontrast der Schrift (WCAG 1.4.3, mindestens 4,5:1), Schema %s', (theme) => {
  const ui = UI_THEMES[theme]
  const chart = CHART_THEMES[theme]
  // Paare aus index.css: Schriftfarbe auf dem Hintergrund, auf dem sie dort vorkommt.
  const pairs: [UiToken, UiToken, string][] = [
    ['text', 'bg', 'Seite, Tasten der Pin-Eingabe'],
    ['text', 'surface', 'Karten, Eingabefelder'],
    ['text', 'amberSoft', 'Bestwert'],
    ['muted', 'surface', 'Nebentext'],
    ['muted', 'bg', 'Tabellenköpfe, Team-Chips'],
    ['accent', 'surface', 'Links, Spares'],
    ['accent', 'bg', 'Links auf der Seite'],
    ['accent', 'amberSoft', 'Spare im aktuellen Frame'],
    ['danger', 'amberSoft', 'Strike im aktuellen Frame'],
    ['onDark', 'navy', 'Kopfleiste, Hauptschaltfläche, Frame-Nummern'],
    ['onDark', 'navy2', 'Schaltfläche beim Überfahren'],
    ['navy', 'amber', 'aktiver Menüpunkt'],
    ['amber', 'navy', 'Abzeichen'],
    ['amberText', 'amberSoft', 'Chips „am Zug“, Hinweise'],
    ['success', 'successSoft', 'Chip „fertig“'],
    ['success', 'surface', 'Formpfeil nach oben'],
    ['danger', 'surface', 'Fehler, Formpfeil nach unten'],
    ['danger', 'dangerSoft', 'Fehlermeldung'],
  ]
  it.each(pairs)('%s auf %s (%s)', (fg, bg) => {
    expect(contrastRatio(ui[fg], ui[bg])).toBeGreaterThanOrEqual(TEXT)
  })

  it('Menüpunkte der Kopfleiste (80 % Deckkraft auf navy)', () => {
    expect(contrastRatio(blend(ui.onDark, 0.8, ui.navy), ui.navy)).toBeGreaterThanOrEqual(TEXT)
  })

  it('Diagrammbeschriftungen', () => {
    expect(contrastRatio(chart.label, ui.surface)).toBeGreaterThanOrEqual(TEXT)
    expect(contrastRatio(chart.labelStrong, ui.surface)).toBeGreaterThanOrEqual(TEXT)
    expect(contrastRatio(ui.onDark, chart.tooltip)).toBeGreaterThanOrEqual(TEXT)
  })

  it('Duell-Matrix und Anteile: lesbare Schrift auf jeder Stufe', () => {
    const backgrounds = new Set<string>()
    for (let share = 0; share <= 1; share += 0.01) {
      const { background, color } = duelColor(share)
      backgrounds.add(background)
      expect(contrastRatio(color, background), `Anteil ${share.toFixed(2)} auf ${background}`).toBeGreaterThanOrEqual(TEXT)
    }
    expect(backgrounds.size, 'alle Stufen der Skala geprüft').toBe(DUEL.ahead.length + DUEL.behind.length + 1)
  })
})

describe.each(THEMES)('Kontrast von Grafiken auf Karten (WCAG 1.4.11, mindestens 3:1), Schema %s', (theme) => {
  const ui = UI_THEMES[theme]
  const chart = CHART_THEMES[theme]
  // Nur was man zum Verstehen braucht. Ausgenommen: Gitter- und Nulllinien und weiße Trennränder (Schmuck), das leere
  // Feld der Anwesenheit (zeigt gerade, dass nichts da ist) und die Duellfarben (die Zahl in der Zelle trägt die Aussage).
  const graphics: [string, string][] = [
    ...chart.series.map((c, i): [string, string] => [`Spielerfarbe ${i + 1}`, c]),
    ['Gruppenschnitt', chart.group],
    ['offene Frames', chart.open],
    ['über dem Schnitt / vorne', chart.ahead],
    ['unter dem Schnitt / hinten', chart.behind],
    ['Spannweite', chart.range],
    ['Schnitt-Markierung', chart.average],
    ['Rahmen des Spielzettels', ui.accent],
    ...chart.attendance.map((c, i): [string, string] => [`Anwesenheit ${i + 1}`, c]),
  ]
  it.each(graphics)('%s (%s)', (_, color) => {
    expect(contrastRatio(color, ui.surface)).toBeGreaterThanOrEqual(GRAPHIC)
  })
})
