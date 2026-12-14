import type { ScoreHistoryEntry } from './types.ts'

/** Eine gemeinsame Partie zweier Spieler, aus Sicht von Spieler A. */
export interface Meeting {
  gameId: number
  playedOn: string
  scoreA: number
  scoreB: number
}

/** Bilanz von Spieler A gegen Spieler B. */
export interface PairRecord {
  wins: number
  losses: number
  ties: number
  /** chronologisch */
  meetings: Meeting[]
}

export interface DuelPlayer {
  id: number
  name: string
  wins: number
  losses: number
  ties: number
  /** Anteil gewonnener Duelle (Unentschieden zählen halb), 0–1 */
  share: number
}

export interface HeadToHead {
  /** nach Gesamtbilanz sortiert, die besten zuerst */
  players: DuelPlayer[]
  pair: (a: number, b: number) => PairRecord | undefined
}

/** Anteil gewonnener Duelle; ein Unentschieden zählt als halber Sieg. */
export const duelShare = (r: { wins: number; losses: number; ties: number }) => {
  const total = r.wins + r.losses + r.ties
  return total > 0 ? (r.wins + r.ties / 2) / total : 0.5
}

/**
 * Direkter Vergleich: In jedem abgeschlossenen Spiel tritt jeder Teilnehmer gegen jeden anderen an;
 * die höhere Punktzahl gewinnt das Duell.
 */
export function buildHeadToHead(history: ScoreHistoryEntry[]): HeadToHead {
  const pairs = new Map<string, PairRecord>()
  const names = new Map<number, string>()
  const byGame = new Map<number, ScoreHistoryEntry[]>()
  for (const e of history) {
    names.set(e.playerId, e.playerName)
    byGame.set(e.gameId, [...(byGame.get(e.gameId) ?? []), e])
  }

  const record = (a: number, b: number) => {
    const key = `${a}:${b}`
    let r = pairs.get(key)
    if (!r) pairs.set(key, (r = { wins: 0, losses: 0, ties: 0, meetings: [] }))
    return r
  }

  // history ist chronologisch sortiert, daher auch die Begegnungen.
  for (const entries of byGame.values()) {
    for (const a of entries) {
      for (const b of entries) {
        if (a.playerId === b.playerId) continue
        const r = record(a.playerId, b.playerId)
        if (a.score > b.score) r.wins++
        else if (a.score < b.score) r.losses++
        else r.ties++
        r.meetings.push({ gameId: a.gameId, playedOn: a.playedOn, scoreA: a.score, scoreB: b.score })
      }
    }
  }

  const players = [...names.entries()]
    .map(([id, name]) => {
      const total = { wins: 0, losses: 0, ties: 0 }
      for (const [key, r] of pairs) {
        if (!key.startsWith(`${id}:`)) continue
        total.wins += r.wins
        total.losses += r.losses
        total.ties += r.ties
      }
      return { id, name, ...total, share: duelShare(total) }
    })
    .filter((p) => p.wins + p.losses + p.ties > 0)
    .sort((a, b) => b.share - a.share || a.name.localeCompare(b.name, 'de'))

  return { players, pair: (a, b) => pairs.get(`${a}:${b}`) }
}

/** So viele gedachte Unentschieden fließen in die Farbe ein: wenige Spiele ergeben blassere Farben. */
const PRIOR_GAMES = 4

/**
 * Anteil für die Einfärbung: zur Mitte hin gedämpft, solange es nur wenige gemeinsame Spiele gibt
 * (1:0 ist noch kein deutlicher Vorsprung, 34:3 schon).
 */
export const colorShare = (r: { wins: number; losses: number; ties: number }) =>
  (r.wins + r.ties / 2 + PRIOR_GAMES / 2) / (r.wins + r.losses + r.ties + PRIOR_GAMES)

/**
 * Zweipolige Skala für den Anteil gewonnener Duelle: Blau = vorne, Rot = hinten, Grau = ausgeglichen.
 * Abgestufte Klassen statt stufenloser Farben, damit die Unterschiede eindeutig ablesbar sind.
 */
const AHEAD = ['#cce3fd', '#84b9f3', '#338ced', '#1b64be']
const BEHIND = ['#fbd3d3', '#f4a0a0', '#ec6061', '#c42f30']
const EVEN = '#efefef'

export const DUEL_SCALE = [
  { label: 'deutlich hinten', color: BEHIND[3] },
  { label: '', color: BEHIND[2] },
  { label: '', color: BEHIND[1] },
  { label: '', color: BEHIND[0] },
  { label: 'ausgeglichen', color: EVEN },
  { label: '', color: AHEAD[0] },
  { label: '', color: AHEAD[1] },
  { label: '', color: AHEAD[2] },
  { label: 'deutlich vorne', color: AHEAD[3] },
]

/** Hintergrund- und Textfarbe für einen Anteil 0–1. */
export function duelColor(share: number): { background: string; color: string } {
  const d = share - 0.5
  const step = Math.abs(d) < 0.05 ? -1 : Math.abs(d) < 0.15 ? 0 : Math.abs(d) < 0.25 ? 1 : Math.abs(d) < 0.35 ? 2 : 3
  if (step < 0) return { background: EVEN, color: '#1b1f2a' }
  const background = (d > 0 ? AHEAD : BEHIND)[step]
  // Weiße Schrift nur auf der dunkelsten Stufe: Erst dort reicht der Kontrast für WCAG AA (4,5:1).
  return { background, color: step >= 3 ? '#ffffff' : '#1b1f2a' }
}
