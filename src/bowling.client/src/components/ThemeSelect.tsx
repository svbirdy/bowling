import { setThemeSetting, THEME_SETTINGS, useTheme, type ThemeSetting } from '../lib/theme.ts'

/** Wahl des Farbschemas: Hell, Dunkel oder wie im Betriebssystem. Die Wahl bleibt im Browser gespeichert. */
export function ThemeSelect() {
  const { setting } = useTheme()
  return (
    <select
      className="theme-select"
      aria-label="Farbschema"
      title="Farbschema"
      value={setting}
      onChange={(e) => setThemeSetting(e.target.value as ThemeSetting)}
    >
      {THEME_SETTINGS.map((s) => (
        <option key={s.value} value={s.value}>
          {s.label}
        </option>
      ))}
    </select>
  )
}
