import type { ScoreHistoryEntry } from './types.ts'
import { DUEL, readableText } from './colors.ts'
import { monthsBetween, periodOf, periodsBetween, QUARTERS_FROM_MONTHS, type Granularity } from './charts.ts'

/** Eine gemeinsame Partie zweier Spieler, aus Sicht von Spieler A. */
export interface Meeting {
  gameId: number
  playedOn: string
  scoreA: number
  scoreB: number
}

/** Bilanz von Spieler A gegen Spieler B. Die einzelnen Begegnungen liefert HeadToHead.meetings. */
export interface PairRecord {
  wins: number
  losses: number
  ties: number
  /** gemeinsame Spiele (wins + losses + ties) */
  games: number
}

export interface DuelPlayer {
  id: number
  name: string
  wins: number
  losses: number
  ties: number
  /** Anteil gewonnener Duelle (Unentschieden zählen halb), 0–1 */
  share: number
  /** Duelle insgesamt (wins + losses + ties) */
  duels: number
}

export interface HeadToHead {
  /** nach Gesamtbilanz sortiert, die besten zuerst */
  players: DuelPlayer[]
  pair: (a: number, b: number) => PairRecord | undefined
  /** Gemeinsame Spiele von A und B aus Sicht von A, chronologisch; erst bei Bedarf ermittelt (nur für das gewählte Paar) */
  meetings: (a: number, b: number) => Meeting[]
}

/** Anteil gewonnener Duelle; ein Unentschieden zählt als halber Sieg. */
export const duelShare = (r: { wins: number; losses: number; ties: number }) => {
  const total = r.wins + r.losses + r.ties
  return total > 0 ? (r.wins + r.ties / 2) / total : 0.5
}

/** Schlüssel eines Spielerpaars als Zahl statt Text: Über viele Jahre gibt es hunderttausende Begegnungen. */
const PAIR_FACTOR = 2 ** 26
const pairKey = (a: number, b: number) => a * PAIR_FACTOR + b

/**
 * Direkter Vergleich: In jedem abgeschlossenen Spiel tritt jeder Teilnehmer gegen jeden anderen an;
 * die höhere Punktzahl gewinnt das Duell.
 */
export function buildHeadToHead(history: ScoreHistoryEntry[]): HeadToHead {
  const names = new Map<number, string>()
  const byGame = new Map<number, ScoreHistoryEntry[]>()
  const gamesOf = new Map<number, number[]>()
  for (const e of history) {
    names.set(e.playerId, e.playerName)
    const game = byGame.get(e.gameId)
    if (game) game.push(e)
    else byGame.set(e.gameId, [e])
    const own = gamesOf.get(e.playerId)
    if (own) own.push(e.gameId)
    else gamesOf.set(e.playerId, [e.gameId])
  }

  // Jedes Paar nur einmal, aus Sicht des Spielers mit der kleineren Id; die Gegenrichtung ergibt sich durch Tauschen.
  // Über 20 Jahre sind das rund eine Million Duelle: nur Zähler, keine Objekte je Begegnung.
  const pairs = new Map<number, PairRecord>()
  for (const entries of byGame.values()) {
    for (let i = 0; i < entries.length; i++) {
      for (let j = i + 1; j < entries.length; j++) {
        let a = entries[i]
        let b = entries[j]
        if (a.playerId === b.playerId) continue
        if (a.playerId > b.playerId) [a, b] = [b, a]
        const key = pairKey(a.playerId, b.playerId)
        let r = pairs.get(key)
        if (!r) pairs.set(key, (r = { wins: 0, losses: 0, ties: 0, games: 0 }))
        if (a.score > b.score) r.wins++
        else if (a.score < b.score) r.losses++
        else r.ties++
        r.games++
      }
    }
  }

  // Bilanz je Spieler in einem Durchlauf über alle Paare (nicht je Spieler alle Paare: bei Hunderten Spielern zu langsam).
  const totals = new Map<number, { wins: number; losses: number; ties: number }>()
  const add = (id: number, wins: number, losses: number, ties: number) => {
    const total = totals.get(id) ?? { wins: 0, losses: 0, ties: 0 }
    total.wins += wins
    total.losses += losses
    total.ties += ties
    totals.set(id, total)
  }
  for (const [key, r] of pairs) {
    const low = Math.floor(key / PAIR_FACTOR)
    add(low, r.wins, r.losses, r.ties)
    add(key - low * PAIR_FACTOR, r.losses, r.wins, r.ties)
  }

  const players = [...names.entries()]
    .map(([id, name]) => {
      const total = totals.get(id) ?? { wins: 0, losses: 0, ties: 0 }
      return { id, name, ...total, share: duelShare(total), duels: total.wins + total.losses + total.ties }
    })
    .filter((p) => p.duels > 0)
    .sort((a, b) => b.share - a.share || a.name.localeCompare(b.name, 'de'))

  const pair = (a: number, b: number): PairRecord | undefined => {
    if (a === b) return undefined
    const r = pairs.get(a < b ? pairKey(a, b) : pairKey(b, a))
    return !r || a < b ? r : { wins: r.losses, losses: r.wins, ties: r.ties, games: r.games }
  }

  // history ist chronologisch sortiert, daher auch die Spiele je Spieler und die Begegnungen.
  const meetings = (a: number, b: number): Meeting[] => {
    const result: Meeting[] = []
    if (a === b) return result
    for (const gameId of new Set(gamesOf.get(a))) {
      const entries = byGame.get(gameId)!
      const own = entries.find((e) => e.playerId === a)!
      const other = entries.find((e) => e.playerId === b)
      if (other) result.push({ gameId, playedOn: own.playedOn, scoreA: own.score, scoreB: other.score })
    }
    return result
  }

  return { players, pair, meetings }
}

/** Begegnungen eines Paars in einem Monat bzw. Quartal, aus Sicht von A */
export interface PeriodMeetings {
  /** „2025-03" bzw. „2025-Q1" */
  period: string
  games: number
  wins: number
  losses: number
  ties: number
  /** mittlerer Punkteabstand A − B (eine Nachkommastelle); null ohne gemeinsame Spiele */
  difference: number | null
}

/** Abschnitt für den Verlauf vieler Begegnungen: Quartale bei mehr als QUARTERS_FROM_MONTHS Monaten Spanne, sonst Monate. */
export function meetingGranularity(meetings: Meeting[]): Granularity {
  if (meetings.length === 0) return 'month'
  const months = monthsBetween(meetings[0].playedOn, meetings[meetings.length - 1].playedOn).length
  return months > QUARTERS_FROM_MONTHS ? 'quarter' : 'month'
}

/** Begegnungen (chronologisch) je Abschnitt, lückenlos vom ersten bis zum letzten. */
export function meetingsByPeriod(meetings: Meeting[], granularity: Granularity): PeriodMeetings[] {
  if (meetings.length === 0) return []
  const periods = new Map<string, PeriodMeetings & { sum: number }>(
    periodsBetween(meetings[0].playedOn, meetings[meetings.length - 1].playedOn, granularity).map((period) => [
      period,
      { period, games: 0, wins: 0, losses: 0, ties: 0, difference: null, sum: 0 },
    ]),
  )
  for (const m of meetings) {
    const p = periods.get(periodOf(m.playedOn, granularity))!
    p.games++
    p.sum += m.scoreA - m.scoreB
    if (m.scoreA > m.scoreB) p.wins++
    else if (m.scoreA < m.scoreB) p.losses++
    else p.ties++
  }
  return [...periods.values()].map(({ sum, ...p }) => ({ ...p, difference: p.games ? Math.round((sum / p.games) * 10) / 10 : null }))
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
const { ahead: AHEAD, behind: BEHIND, even: EVEN } = DUEL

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
  const step: number = Math.abs(d) < 0.05 ? -1 : Math.abs(d) < 0.15 ? 0 : Math.abs(d) < 0.25 ? 1 : Math.abs(d) < 0.35 ? 2 : 3
  const background = step < 0 ? EVEN : (d > 0 ? AHEAD : BEHIND)[step]
  return { background, color: readableText(background, DUEL.text, DUEL.textOnDark) }
}
