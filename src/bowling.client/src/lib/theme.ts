import { useSyncExternalStore } from 'react'
import { CHART_THEMES, UI_THEMES, type ChartPalette, type Theme } from './colors.ts'

/** Wahl des Farbschemas: fest hell, fest dunkel oder wie im Betriebssystem eingestellt. */
export type ThemeSetting = 'light' | 'dark' | 'system'

export const THEME_SETTINGS: { value: ThemeSetting; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Hell' },
  { value: 'dark', label: 'Dunkel' },
]

/** Schlüssel im localStorage. index.html liest ihn vor dem ersten Zeichnen ebenfalls: beide gleich halten. */
export const THEME_STORAGE_KEY = 'bowling.theme'

const isSetting = (v: unknown): v is ThemeSetting => v === 'light' || v === 'dark' || v === 'system'

function loadSetting(): ThemeSetting {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY)
    return isSetting(raw) ? raw : 'system'
  } catch {
    return 'system'
  }
}

const media = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : undefined

let setting: ThemeSetting = loadSetting()
let state = { setting, theme: resolve(setting) }
const listeners = new Set<() => void>()

function resolve(s: ThemeSetting): Theme {
  return s === 'system' ? (media?.matches ? 'dark' : 'light') : s
}

/** Schema auf die Seite übertragen: data-theme wählt in index.css die Farben, theme-color färbt die Browserleiste. */
function apply(theme: Theme) {
  if (typeof document === 'undefined') return
  document.documentElement.dataset.theme = theme
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', UI_THEMES[theme].navy)
}

function update() {
  const theme = resolve(setting)
  if (theme === state.theme && setting === state.setting) return
  state = { setting, theme }
  apply(theme)
  listeners.forEach((l) => l())
}

apply(state.theme)
// Steht die Einstellung auf „System“, folgt die App einem Wechsel im Betriebssystem sofort.
media?.addEventListener('change', update)
// Eine Änderung in einem anderen Tab übernehmen.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key !== THEME_STORAGE_KEY) return
    setting = isSetting(e.newValue) ? e.newValue : 'system'
    update()
  })
}

export function setThemeSetting(next: ThemeSetting) {
  setting = next
  try {
    localStorage.setItem(THEME_STORAGE_KEY, next)
  } catch {
    // Speichern ist nur Komfort; ohne localStorage gilt die Wahl bis zum Neuladen.
  }
  update()
}

/** Benachrichtigt bei jedem Wechsel des Schemas oder der Einstellung. */
export function subscribeTheme(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export const currentTheme = (): Theme => state.theme

const getState = () => state

/** Einstellung und daraus aufgelöstes Schema. */
export function useTheme(): { setting: ThemeSetting; theme: Theme } {
  return useSyncExternalStore(subscribeTheme, getState, getState)
}

/** Diagrammfarben des aktuellen Schemas; Komponenten zeichnen beim Wechsel neu. */
export function useChartColors(): ChartPalette {
  return CHART_THEMES[useTheme().theme]
}
