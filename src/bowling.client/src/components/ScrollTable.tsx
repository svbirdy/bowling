import type { ReactNode } from 'react'
import { useScrollable } from '../lib/useScrollable.ts'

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
  const [ref, scrolls] = useScrollable<HTMLDivElement>(children)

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
