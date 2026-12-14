export const PINS = 10
export const FRAME_COUNT = 10

export interface Frame {
  number: number
  rolls: number[]
  /** Anzeige je Wurf-Kästchen (Frames 1–9: 2 Kästchen, Frame 10: 3 Kästchen). */
  marks: string[]
  frameScore: number | null
  cumulative: number | null
  isStrike: boolean
  isSpare: boolean
  isComplete: boolean
}

export interface ScoreState {
  /** Immer 10 Frames; noch nicht gespielte Frames sind leer. */
  frames: Frame[]
  total: number
  isComplete: boolean
  strikes: number
  spares: number
  /** Frame (1–10), in den der nächste Wurf gehört. */
  currentFrame: number
  /** Höchste erlaubte Pinzahl für den nächsten Wurf; null, wenn das Spiel beendet oder ungültig ist. */
  nextRollMax: number | null
  /** true, wenn für den nächsten Wurf alle Pins stehen (Strike möglich statt Spare). */
  nextRollFresh: boolean
  error: string | null
}

const mark = (pins: number) => (pins === 0 ? '-' : String(pins))

/**
 * Wertet die Würfe eines Spielers aus. Ungültige Würfe werden nicht geworfen,
 * sondern in `error` gemeldet (der gültige Teil wird trotzdem ausgewertet).
 */
export function scoreGame(rolls: readonly number[]): ScoreState {
  const starts: { start: number; length: number }[] = []
  let error: string | null = null
  let i = 0

  const bad = rolls.findIndex((r) => !Number.isInteger(r) || r < 0 || r > PINS)
  const valid = bad === -1 ? rolls : rolls.slice(0, bad)
  if (bad !== -1) error = `Wurf ${bad + 1}: ${rolls[bad]} ist kein gültiger Wert.`

  for (let f = 1; f < FRAME_COUNT && i < valid.length; f++) {
    const first = valid[i]
    if (first === PINS || i + 1 >= valid.length) {
      starts.push({ start: i, length: 1 })
      i += 1
      continue
    }
    if (first + valid[i + 1] > PINS) {
      error ??= `Frame ${f}: ${first} + ${valid[i + 1]} ergibt mehr als ${PINS} Pins.`
      starts.push({ start: i, length: 1 })
      i = valid.length
      break
    }
    starts.push({ start: i, length: 2 })
    i += 2
  }

  if (i < valid.length) {
    const tenth = valid.slice(i, i + 3)
    if (valid.length - i > 3) error ??= 'Frame 10: Das Spiel ist bereits beendet.'
    starts.push({ start: i, length: tenth.length })
  }

  const frames: Frame[] = []
  let running: number | null = 0
  let total = 0
  let strikes = 0
  let spares = 0

  starts.forEach(({ start, length }, index) => {
    const number = index + 1
    const r = valid.slice(start, start + length)
    let frameScore: number | null = null
    let isStrike = r[0] === PINS
    let isSpare = false
    let isComplete: boolean
    let marks: string[]

    if (number < FRAME_COUNT) {
      isSpare = !isStrike && r.length === 2 && r[0] + r[1] === PINS
      isComplete = isStrike || r.length === 2
      const bonus = isStrike ? 2 : isSpare ? 1 : 0
      const next = start + length
      if (isComplete && next + bonus <= valid.length) {
        frameScore = sum(r) + sum(valid.slice(next, next + bonus))
      }
      if (isStrike) strikes++
      if (isSpare) spares++
      marks = isStrike ? ['', 'X'] : [mark(r[0]), r.length < 2 ? '' : isSpare ? '/' : mark(r[1])]
    } else {
      const t = analyseTenth(r)
      if (t.error) error ??= t.error
      isStrike = r[0] === PINS
      isSpare = !isStrike && r.length >= 2 && r[0] + r[1] === PINS
      isComplete = t.complete
      frameScore = isComplete ? sum(r) : null
      strikes += t.strikes
      spares += t.spares
      marks = t.marks
    }

    if (frameScore !== null) total += frameScore
    running = running !== null && frameScore !== null ? running + frameScore : null
    frames.push({ number, rolls: r, marks, frameScore, cumulative: running, isStrike, isSpare, isComplete })
  })

  const last = frames.at(-1)
  const isComplete = frames.length === FRAME_COUNT && !!last?.isComplete

  // Nächsten Wurf bestimmen
  let currentFrame = 1
  let nextRollMax: number | null = PINS
  let nextRollFresh = true
  if (error || isComplete) {
    currentFrame = Math.min(frames.length || 1, FRAME_COUNT)
    nextRollMax = null
    nextRollFresh = false
  } else if (last) {
    if (last.number < FRAME_COUNT) {
      if (last.isComplete) {
        currentFrame = last.number + 1
      } else {
        currentFrame = last.number
        nextRollMax = PINS - last.rolls[0]
        nextRollFresh = false
      }
    } else {
      currentFrame = FRAME_COUNT
      const [a, b] = last.rolls
      if (last.rolls.length === 1) {
        nextRollFresh = a === PINS
        nextRollMax = a === PINS ? PINS : PINS - a
      } else {
        // zweiter Wurf war Strike nach Strike, oder Spare → frische Pins
        nextRollFresh = (a === PINS && b === PINS) || (a < PINS && a + b === PINS)
        nextRollMax = nextRollFresh ? PINS : PINS - b
      }
    }
  }

  while (frames.length < FRAME_COUNT) {
    const number = frames.length + 1
    frames.push({
      number,
      rolls: [],
      marks: number === FRAME_COUNT ? ['', '', ''] : ['', ''],
      frameScore: null,
      cumulative: null,
      isStrike: false,
      isSpare: false,
      isComplete: false,
    })
  }

  return { frames, total, isComplete, strikes, spares, currentFrame, nextRollMax, nextRollFresh, error }
}

function analyseTenth(r: number[]) {
  let strikes = 0
  let spares = 0
  let error: string | null = null
  const [a, b, c] = r
  const marks = ['', '', '']

  if (a !== undefined) {
    marks[0] = a === PINS ? 'X' : mark(a)
    if (a === PINS) strikes++
  }
  if (b !== undefined) {
    if (a === PINS) {
      marks[1] = b === PINS ? 'X' : mark(b)
      if (b === PINS) strikes++
    } else if (a + b > PINS) {
      error = `Frame 10: ${a} + ${b} ergibt mehr als ${PINS} Pins.`
    } else if (a + b === PINS) {
      marks[1] = '/'
      spares++
    } else {
      marks[1] = mark(b)
    }
  }
  const bonus = b !== undefined && (a === PINS || a + b === PINS)
  if (c !== undefined) {
    if (!bonus) {
      error ??= 'Frame 10: Ein dritter Wurf gibt es nur nach Strike oder Spare.'
    } else if (a === PINS && b < PINS) {
      if (b + c > PINS) error ??= `Frame 10: ${b} + ${c} ergibt mehr als ${PINS} Pins.`
      else if (b + c === PINS) {
        marks[2] = '/'
        spares++
      } else marks[2] = mark(c)
    } else {
      marks[2] = c === PINS ? 'X' : mark(c)
      if (c === PINS) strikes++
    }
  }

  const complete = !error && (r.length === 3 || (r.length === 2 && !bonus))
  return { complete, strikes, spares, marks, error }
}

function sum(values: readonly number[]) {
  return values.reduce((a, b) => a + b, 0)
}

/**
 * Übersetzt eine Tastatur-/Knopf-Eingabe in eine Pinzahl für den nächsten Wurf.
 * Unterstützt 0–9, „-“ (0), „X“ (Strike) und „/“ (Spare).
 */
export function inputToPins(input: string, state: ScoreState): number | null {
  const max = state.nextRollMax
  if (max === null) return null
  const key = input.toLowerCase()
  if (key === 'x') return state.nextRollFresh ? PINS : null
  if (key === '/') return state.nextRollFresh ? null : max
  if (key === '-') return 0
  if (/^\d+$/.test(key)) {
    const pins = Number(key)
    return pins <= max ? pins : null
  }
  return null
}
