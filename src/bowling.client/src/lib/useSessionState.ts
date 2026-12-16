import { useCallback, useState } from 'react'

const PREFIX = 'bowling:'

function read<T>(key: string, initial: T): T {
  try {
    const raw = sessionStorage.getItem(PREFIX + key)
    return raw === null ? initial : (JSON.parse(raw) as T)
  } catch {
    return initial
  }
}

/**
 * Wie useState, aber für die Dauer des Browser-Tabs gemerkt (sessionStorage): Suche und Filter bleiben erhalten, wenn
 * man die Seite verlässt und zurückkehrt, etwa beim Wechsel zwischen Spielern und Teams.
 */
export function useSessionState<T>(key: string, initial: T): [T, (value: T) => void] {
  const [value, setValue] = useState(() => read(key, initial))
  const set = useCallback(
    (next: T) => {
      setValue(next)
      try {
        sessionStorage.setItem(PREFIX + key, JSON.stringify(next))
      } catch {
        // Speichern ist nur Komfort; ohne sessionStorage gilt die Einstellung bis zum Verlassen der Seite.
      }
    },
    [key],
  )
  return [value, set]
}
