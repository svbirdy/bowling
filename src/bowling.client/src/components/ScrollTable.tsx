import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'

interface Props {
  /** Name des Bereichs für Screenreader, solange er scrollt (z. B. „Letzte Spiele“) */
  label: string
  /** Zusätzliche Klassen, z. B. „card“ */
  className?: string
  children: ReactNode
}

/**
 * Hülle für breite Tabellen, die auf schmalen Bildschirmen seitlich scrollen. Sobald der Inhalt breiter ist als der
 * Platz, wird die Hülle fokussierbar und ein benannter Bereich, damit sie sich auch per Tastatur scrollen lässt
 * (WCAG 2.1.1). Passt alles, bleibt sie ein schlichtes div ohne zusätzlichen Tabstopp.
 */
export function ScrollTable({ label, className, children }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const [scrolls, setScrolls] = useState(false)

  // Bei neuem Inhalt noch vor dem Zeichnen prüfen: Nachgeladene Daten machen die Hülle sonst erst einen Frame später
  // (über den ResizeObserver) fokussierbar, und so lange wäre sie per Tastatur nicht erreichbar.
  useLayoutEffect(() => {
    const el = ref.current
    if (el) setScrolls(el.scrollWidth > el.clientWidth)
  }, [children])

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const check = () => setScrolls(el.scrollWidth > el.clientWidth)
    check()
    // Die Hülle ändert ihre Breite mit dem Fenster, die Tabelle ihre mit den Daten.
    const observer = new ResizeObserver(check)
    observer.observe(el)
    for (const child of el.children) observer.observe(child)
    return () => observer.disconnect()
  }, [])

  return (
    <div
      ref={ref}
      className={className ? `${className} table-wrap` : 'table-wrap'}
      {...(scrolls && { tabIndex: 0, role: 'region', 'aria-label': label })}
    >
      {children}
    </div>
  )
}
