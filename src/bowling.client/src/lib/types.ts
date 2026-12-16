export interface Info {
  hostName: string
  fullyQualifiedHostName: string | null
  port: number
  url: string
  devServerUrl: string | null
  ipAddresses: string[]
  environment: string
  framework: string
}

export interface Player {
  id: number
  name: string
  teamId: number | null
  teamName: string | null
  createdAtUtc: string
  gamesPlayed: number
  /** Datum des letzten Spiels (ISO); null = noch nie gespielt */
  lastPlayedOn: string | null
}

export interface Team {
  id: number
  name: string
  createdAtUtc: string
  players: { id: number; name: string }[]
}

export interface GameEntry {
  playerId: number
  playerName: string
  position: number
  rolls: number[]
  score: number
  isComplete: boolean
  strikes: number
  spares: number
}

export interface Game {
  id: number
  /** ISO-Datum (YYYY-MM-DD) */
  playedOn: string
  location: string | null
  notes: string | null
  createdAtUtc: string
  updatedAtUtc: string
  entries: GameEntry[]
}

/** Eine Seite der Spieleliste: ganze Spieltage, der neueste zuerst. */
export interface GamePage {
  items: Game[]
  /** Für die nächste Seite als `before` übergeben; null, wenn es keine älteren Spiele gibt */
  nextBefore: string | null
}

/** Ein laufendes Spiel mit seiner Nummer am Spieltag (wie in der Spieleliste, mit Spielerfilter unter dessen Spielen) */
export interface RunningGame {
  game: Game
  number: number
}

/** Ein Monat mit Spielen, für den Sprung in der Spieleliste */
export interface GameMonth {
  /** YYYY-MM */
  month: string
  /** Anzahl der Spieltage */
  days: number
  /** Anzahl der Spiele */
  games: number
}

/** Vorschläge für den Spiel-Editor */
export interface GameSuggestions {
  /** Zuletzt verwendete Orte, der neueste zuerst */
  locations: string[]
  /** Aufstellung des letzten Spiels */
  lastLineup: { id: number; name: string }[]
}

export interface SaveGameRequest {
  playedOn: string
  location: string | null
  notes: string | null
  entries: { playerId: number; rolls: number[] }[]
  /** Beim Ändern: Stand (updatedAtUtc), auf dem die Änderung beruht – sonst antwortet der Server mit 409 und dem aktuellen Spiel. */
  expectedUpdatedAtUtc?: string | null
}

/** Eine Änderung auf dem Server, gemeldet über /api/events. */
export interface ServerChange {
  entity: 'game' | 'player' | 'team'
  action: 'created' | 'updated' | 'deleted'
  id: number
  updatedAtUtc: string | null
  /** Tab-Kennung des Auslösers */
  origin: string | null
  /** Ändert Auswertungen (abgeschlossene Ergebnisse, Namen, Teams) – ein weiterer Wurf in einem laufenden Spiel nicht. */
  affectsResults: boolean
}

export interface PlayerStats {
  playerId: number
  playerName: string
  gamesCompleted: number
  average: number | null
  best: number | null
  worst: number | null
  strikes: number
  spares: number
  strikesPerGame: number | null
  sparesPerGame: number | null
  wins: number
  lastPlayedOn: string | null
  recentScores: number[]
}

export interface ScoreHistoryEntry {
  gameId: number
  /** ISO-Datum (YYYY-MM-DD) */
  playedOn: string
  playerId: number
  playerName: string
  score: number
}

/**
 * Eine Seite der Ergebnis-Historie, wie der Server sie überträgt: Datum je Spiel und Name je Spieler nur einmal
 * (über viele Jahre halb so viel nach der Kompression).
 */
export interface ScoreHistoryWirePage {
  /** Spielername nach Spieler-ID */
  players: Record<string, string>
  /** chronologisch; `scores` abwechselnd Spieler-ID und Ergebnis, nach Spielername */
  games: { gameId: number; playedOn: string; scores: number[] }[]
  next: string | null
}

/** Eine Seite der Ergebnis-Historie: alle Ergebnisse ganzer Spiele, chronologisch. */
export interface ScoreHistoryPage {
  items: ScoreHistoryEntry[]
  /** Für die nächste Seite als `after` übergeben; null, wenn es keine weiteren gibt */
  next: string | null
}

export interface FrameTotals {
  /** Frame-Nummer 1–10 */
  number: number
  /** Summe der Frame-Punkte inkl. Bonus */
  scoreSum: number
  strikes: number
  spares: number
  open: number
}

export interface PlayerFrameStats {
  playerId: number
  playerName: string
  games: number
  frames: FrameTotals[]
  /** Häufigkeit des ersten Wurfs je Frame, Index = umgeworfene Pins (0–10) */
  firstBallCounts: number[]
  /** alle Strikes inkl. Bonuswürfe im 10. Frame */
  strikes: number
  /** Würfe auf ein volles Pin-Bild inkl. Bonuswürfe im 10. Frame (10–12 je Spiel) */
  strikeChances: number
  /** alle Spares inkl. 10. Frame (auch X 7 /) */
  spares: number
  /** Würfe auf Restpins inkl. 3. Wurf im 10. Frame nach Strike + Restwurf */
  spareChances: number
}

/** Summen der Ergebnisse eines Spielers, aus denen das Profil Schnitt, Schwankung und Siegquote rechnet */
export interface ScoreTotals {
  sum: number
  sumOfSquares: number
  /** Spiele mit mindestens einem weiteren abgeschlossenen Spielzettel */
  gamesWithOpponents: number
  /** davon gewonnen; bei Gleichstand zählt das Spiel für alle Besten */
  wins: number
}

/** Antwort von /api/stats/frames: Frame-Statistik und Ergebnissummen je Spieler */
export interface PlayerFrameStatsWithScores extends PlayerFrameStats {
  scores: ScoreTotals
}

export interface TeamMemberStats {
  playerId: number
  playerName: string
  gamesCompleted: number
  average: number | null
}

export interface TeamDay {
  /** ISO-Datum (YYYY-MM-DD) */
  playedOn: string
  average: number
  gamesCompleted: number
}

/** Teamstatistik nach aktueller Teamzugehörigkeit der Spieler. */
export interface TeamStats {
  teamId: number
  teamName: string
  members: TeamMemberStats[]
  gamesCompleted: number
  average: number | null
  best: number | null
  bestBy: string | null
  strikesPerGame: number | null
  sparesPerGame: number | null
  /** Spiele, an denen mindestens ein weiteres Team teilgenommen hat */
  duelsPlayed: number
  /** Davon mit dem höchsten Teamschnitt (Gleichstand zählt für alle Besten) */
  duelsWon: number
  history: TeamDay[]
}

export interface RecordEntry {
  playerId: number
  playerName: string
  gameId: number
  /** ISO-Datum (YYYY-MM-DD) */
  playedOn: string
  value: number
}

/** Bestenliste: je Spieler sein bester Wert, die besten zuerst. */
export interface RecordCategory {
  key: string
  title: string
  description: string
  unit: string
  top: RecordEntry[]
}

export interface MilestoneDefinition {
  key: string
  title: string
  description: string
}

export interface MilestoneEvent {
  key: string
  title: string
  playerId: number
  playerName: string
  gameId: number
  playedOn: string
  score: number
  detail: string
}

export interface PlayerMilestones {
  playerId: number
  playerName: string
  games: number
  /** Stand je Meilenstein, immer über die ganze Geschichte */
  milestones: { key: string; firstOn: string; firstGameId: number; count: number; lastOn: string; lastGameId: number; lastDetail: string }[]
}

export interface RecordBook {
  categories: RecordCategory[]
  definitions: MilestoneDefinition[]
  players: PlayerMilestones[]
  /** Alle Meilenstein-Ereignisse, chronologisch */
  events: MilestoneEvent[]
}
