import { MILESTONE_ICONS } from '../lib/milestones.ts'
import type { MilestoneDefinition } from '../lib/types.ts'

/** Aufklappbare Legende: Symbol, Name und Bedingung jedes Meilensteins – auch ohne Maus lesbar. */
export function MilestoneLegend({ definitions }: { definitions: MilestoneDefinition[] }) {
  return (
    <details className="milestone-legend">
      <summary>Was bedeuten die Meilensteine?</summary>
      <dl className="milestone-legend__list">
        {definitions.map((d) => (
          <div key={d.key} className="milestone-legend__item">
            <dt>
              <span className="badge" aria-hidden="true">
                {MILESTONE_ICONS[d.key]}
              </span>
              <strong>{d.title}</strong>
            </dt>
            <dd className="muted small">{d.description}</dd>
          </div>
        ))}
      </dl>
    </details>
  )
}
