import { useCallback, useState } from 'react'
import { DEFAULT_HANDICAP, type HandicapSettings } from './handicap.ts'

const STORAGE_KEY = 'bowling.handicap'

function load(): HandicapSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return DEFAULT_HANDICAP
    const parsed = JSON.parse(raw) as Partial<HandicapSettings>
    return { ...DEFAULT_HANDICAP, ...parsed }
  } catch {
    return DEFAULT_HANDICAP
  }
}

/** Handicap-Einstellungen, im Browser gespeichert. */
export function useHandicapSettings(): [HandicapSettings, (next: HandicapSettings) => void] {
  const [settings, setSettings] = useState(load)
  const update = useCallback((next: HandicapSettings) => {
    setSettings(next)
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    } catch {
      // Speichern ist nur Komfort; ohne localStorage gilt die Einstellung bis zum Neuladen.
    }
  }, [])
  return [settings, update]
}
