import type { ReactNode } from 'react'
import { setThemeSetting, THEME_SETTINGS, useTheme, type ThemeSetting } from '../lib/theme.ts'

/** Symbole im Stil der Strichgrafiken: 24er-Raster, Farbe aus `currentColor`. */
const ICONS: Record<ThemeSetting, ReactNode> = {
  light: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
    </>
  ),
  dark: <path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11Z" />,
  system: (
    <>
      <rect x="3" y="4" width="18" height="12" rx="2" />
      <path d="M8 20h8M12 16v4" />
    </>
  ),
}

/**
 * Wahl des Farbschemas als Segment-Schalter: Hell, Dunkel oder wie im Betriebssystem. Darunter liegen echte
 * Radio-Buttons (Pfeiltasten, Screenreader); die Wahl bleibt im Browser gespeichert.
 */
export function ThemeSelect() {
  const { setting } = useTheme()
  return (
    <div className="theme-switch" role="radiogroup" aria-label="Farbschema">
      {THEME_SETTINGS.map((s) => (
        <label key={s.value} className="theme-switch__option" title={s.label}>
          <input
            className="theme-switch__input"
            type="radio"
            name="theme"
            value={s.value}
            checked={setting === s.value}
            onChange={() => setThemeSetting(s.value)}
          />
          <svg
            className="theme-switch__icon"
            viewBox="0 0 24 24"
            width="18"
            height="18"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            {ICONS[s.value]}
          </svg>
          <span className="visually-hidden">{s.label}</span>
        </label>
      ))}
    </div>
  )
}
