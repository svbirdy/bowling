import { useEffect, useLayoutEffect, useRef, useState } from 'react'

/**
 * Ob ein Element seitlich scrollt (Inhalt breiter als der Platz). Solche Bereiche müssen per Tastatur erreichbar sein
 * (WCAG 2.1.1): Wer das Ergebnis nutzt, macht das Element dann fokussierbar und benennt es.
 * @param content ändert sich mit dem Inhalt; dann wird noch vor dem Zeichnen neu geprüft.
 */
export function useScrollable<T extends HTMLElement>(content: unknown) {
  const ref = useRef<T>(null)
  const [scrolls, setScrolls] = useState(false)

  // Bei neuem Inhalt noch vor dem Zeichnen prüfen: Nachgeladene Daten machen das Element sonst erst einen Frame später
  // (über den ResizeObserver) fokussierbar, und so lange wäre es per Tastatur nicht erreichbar.
  useLayoutEffect(() => {
    const el = ref.current
    if (el) setScrolls(el.scrollWidth > el.clientWidth)
  }, [content])

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const check = () => setScrolls(el.scrollWidth > el.clientWidth)
    check()
    // Das Element ändert seine Breite mit dem Fenster, sein Inhalt seine mit den Daten.
    const observer = new ResizeObserver(check)
    observer.observe(el)
    for (const child of el.children) observer.observe(child)
    return () => observer.disconnect()
  }, [])

  return [ref, scrolls] as const
}
