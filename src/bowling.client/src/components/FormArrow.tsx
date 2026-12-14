import { formatNumber } from '../lib/format.ts'
import { describeForm, FORM_LABELS, type Form, type FormTrend } from '../lib/form.ts'

const ARROWS: Record<FormTrend, string> = { up: '↗', flat: '→', down: '↘' }

/** Formpfeil mit Abstand in Punkten; Pfeil und Vorzeichen tragen die Aussage, die Farbe unterstützt nur. */
export function FormArrow({ form }: { form: Form | null }) {
  if (!form) {
    return (
      <span className="form-arrow form-arrow--none" title={describeForm(null)}>
        –
      </span>
    )
  }

  const sign = form.diff > 0 ? '+' : form.diff < 0 ? '−' : '±'
  return (
    <span className={`form-arrow form-arrow--${form.trend}`} title={describeForm(form)}>
      <span className="form-arrow__icon" aria-hidden="true">
        {ARROWS[form.trend]}
      </span>
      <span className="visually-hidden">{FORM_LABELS[form.trend]}, </span>
      {sign}
      {formatNumber(Math.abs(form.diff))}
    </span>
  )
}
