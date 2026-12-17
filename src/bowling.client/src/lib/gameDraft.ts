import type { Game } from './types.ts'

/** Ein Spieler im Entwurf eines Spiels */
export interface Participant {
  playerId: number
  name: string
  rolls: number[]
  /** Reihum mitgespielt nach dem Dazukommen: so viele Frames hinter den anderen (0: von Anfang an oder nachgeholt) */
  framesBehind: number
}

/** Entwurf eines Spiels im Editor: was gerade angezeigt und als Nächstes gespeichert wird */
export interface Draft {
  playedOn: string
  location: string
  notes: string
  participants: Participant[]
}

export function toDraft(game: Game): Draft {
  return {
    playedOn: game.playedOn,
    location: game.location ?? '',
    notes: game.notes ?? '',
    participants: game.entries.map((e) => ({ playerId: e.playerId, name: e.playerName, rolls: [...e.rolls], framesBehind: e.framesBehind })),
  }
}

/**
 * Stand eines Spiels (updatedAtUtc) als vergleichbare Zahl in 100-ns-Schritten. Der Server zählt den Stand bei jeder
 * Änderung hoch, auch innerhalb derselben Millisekunde; `Date` wäre dafür zu grob.
 */
function stampTicks(stamp: string): bigint | null {
  const match = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,7}))?Z?$/.exec(stamp)
  if (!match) return null
  const seconds = Date.parse(`${match[1]}Z`)
  if (Number.isNaN(seconds)) return null
  return BigInt(seconds) * 10_000n + BigInt((match[2] ?? '').padEnd(7, '0'))
}

/**
 * true, wenn `stamp` ein neuerer Stand ist als `known`. Ohne bekannten Stand ist alles neuer; nicht lesbare Angaben
 * gelten als neuer, sobald sie sich unterscheiden (lieber einmal zu oft nachladen als eine Änderung verpassen).
 */
export function isNewerStamp(stamp: string | null | undefined, known: string | null): boolean {
  if (!stamp) return false
  if (!known) return true
  const a = stampTicks(stamp)
  const b = stampTicks(known)
  return a === null || b === null ? stamp !== known : a > b
}

const sameRolls = (a: readonly number[], b: readonly number[]) => a.length === b.length && a.every((r, i) => r === b[i])
const startsWith = (rolls: readonly number[], prefix: readonly number[]) => prefix.every((r, i) => rolls[i] === r)

/** Kennzeichen für Änderungen an derselben Stelle, die sich nicht zusammenführen lassen */
const CONFLICT = Symbol('conflict')
type Merged<T> = T | typeof CONFLICT

/**
 * Dreiwege-Vergleich eines Werts: Was nur eine Seite geändert hat, gewinnt. Beide gleich geändert ist kein Konflikt.
 * Gilt der Wert als unverändert, bleibt die eigene Fassung (bei Texten etwa ein gerade getipptes Leerzeichen am Ende).
 */
function mergeValue<T>(base: T, mine: T, theirs: T, same: (a: T, b: T) => boolean): Merged<T> {
  if (same(theirs, base) || same(mine, theirs)) return mine
  if (same(mine, base)) return theirs
  return CONFLICT
}

/** Texte zählen ohne Leerzeichen am Rand (der Server speichert sie so); die eigene Eingabe bleibt, wie sie ist. */
const sameText = (a: string, b: string) => a.trim() === b.trim()

/**
 * Würfe eines Spielers. Haben beide Seiten nur Würfe angehängt und die eine Fassung ist der Anfang der anderen
 * (dieselben Würfe, auf einem Gerät schon weiter), gilt die längere.
 */
function mergeRolls(base: number[], mine: number[], theirs: number[]): Merged<number[]> {
  const merged = mergeValue(base, mine, theirs, sameRolls)
  if (merged !== CONFLICT) return merged
  if (startsWith(mine, base) && startsWith(theirs, base)) {
    if (startsWith(theirs, mine)) return theirs
    if (startsWith(mine, theirs)) return mine
  }
  return CONFLICT
}

/**
 * Führt eigene, noch nicht gespeicherte Änderungen (`mine`) mit dem neuen Stand eines anderen Geräts (`theirs`)
 * zusammen. `base` ist der Stand, auf dem `mine` beruht. Würfe werden je Spieler verglichen: Tragen zwei Geräte für
 * verschiedene Spieler ein, geht nichts verloren. Liefert null, wenn beide dieselbe Stelle verschieden geändert haben
 * (etwa die Würfe desselben Spielers oder beide die Notizen); das muss dann jemand entscheiden.
 */
export function mergeDrafts(base: Draft, mine: Draft, theirs: Draft): Draft | null {
  const playedOn = mergeValue(base.playedOn, mine.playedOn, theirs.playedOn, (a, b) => a === b)
  const location = mergeValue(base.location, mine.location, theirs.location, sameText)
  const notes = mergeValue(base.notes, mine.notes, theirs.notes, sameText)
  if (playedOn === CONFLICT || location === CONFLICT || notes === CONFLICT) return null

  const find = (draft: Draft, id: number) => draft.participants.find((p) => p.playerId === id)
  // Reihenfolge des anderen Geräts, eigene neue Spieler dahinter
  const ids = [...new Set([...theirs.participants, ...mine.participants].map((p) => p.playerId))]
  const participants: Participant[] = []
  for (const id of ids) {
    const b = find(base, id)
    const m = find(mine, id)
    const t = find(theirs, id)
    if (m && t) {
      const rolls = mergeRolls(b?.rolls ?? [], m.rolls, t.rolls)
      const framesBehind = mergeValue(b?.framesBehind ?? 0, m.framesBehind, t.framesBehind, (x, y) => x === y)
      if (rolls === CONFLICT || framesBehind === CONFLICT) return null
      participants.push({ ...t, rolls, framesBehind })
    } else if (m || t) {
      const kept = (m ?? t)!
      if (!b) participants.push(kept) // von einer Seite neu hinzugefügt
      // Von der anderen Seite entfernt: nur, wenn hier an seinen Würfen nichts geändert wurde
      else if (!sameRolls(kept.rolls, b.rolls)) return null
    }
  }
  return { playedOn, location, notes, participants }
}
