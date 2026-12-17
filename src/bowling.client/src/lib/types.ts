// Typen der API. Was der Server liefert, kommt aus dem OpenAPI-Dokument (api-schema.d.ts, npm run api:typen); die
// Beschreibungen der Felder stehen dort, als XML-Kommentare der DTOs auf dem Server. Hier stehen nur die Namen, unter
// denen der Client sie verwendet, und Typen, die es nur im Client gibt.
import type {
  DataChangeDto,
  FrameTotals as FrameTotalsDto,
  GameDto,
  GameEntryDto,
  GameMonthDto,
  GamePageDto,
  GameSuggestionsDto,
  InfoDto,
  MilestoneDefinition as MilestoneDefinitionDto,
  MilestoneEvent as MilestoneEventDto,
  PlayerDto,
  PlayerFrameStatsDto,
  PlayerMilestones as PlayerMilestonesDto,
  PlayerStatsDto,
  RecordBookResult,
  RecordCategory as RecordCategoryDto,
  RecordEntry as RecordEntryDto,
  RunningGameDto,
  SaveGameRequest as SaveGameRequestDto,
  ScoreHistoryPageDto,
  ScoreTotalsDto,
  TeamDayDto,
  TeamDto,
  TeamMemberStatsDto,
  TeamStatsDto,
} from './api-schema'

export type Info = InfoDto
export type Player = PlayerDto
export type Team = TeamDto

export type GameEntry = GameEntryDto
export type Game = GameDto
export type GamePage = GamePageDto
export type RunningGame = RunningGameDto
export type GameMonth = GameMonthDto
export type GameSuggestions = GameSuggestionsDto
export type SaveGameRequest = SaveGameRequestDto

export type PlayerStats = PlayerStatsDto
/** Eine Seite der Ergebnis-Historie, wie der Server sie überträgt (kompakt, siehe expandHistoryPage in api.ts). */
export type ScoreHistoryWirePage = ScoreHistoryPageDto

export type FrameTotals = FrameTotalsDto
/** Antwort von /api/stats/frames: Frame-Statistik und Ergebnissummen je Spieler */
export type PlayerFrameStatsWithScores = PlayerFrameStatsDto
/** Frame-Statistik ohne Ergebnissummen, z. B. über mehrere Spieler zusammengefasst (frameStats.ts) */
export type PlayerFrameStats = Omit<PlayerFrameStatsDto, 'scores'>
export type ScoreTotals = ScoreTotalsDto

export type TeamMemberStats = TeamMemberStatsDto
export type TeamDay = TeamDayDto
export type TeamStats = TeamStatsDto

export type RecordEntry = RecordEntryDto
export type RecordCategory = RecordCategoryDto
export type MilestoneDefinition = MilestoneDefinitionDto
export type MilestoneEvent = MilestoneEventDto
export type PlayerMilestones = PlayerMilestonesDto
export type RecordBook = RecordBookResult

/**
 * Eine Änderung auf dem Server, gemeldet über /api/events. Der Server überträgt Art und Aktion als Text; der Client
 * kennt nur diese Werte.
 */
export type ServerChange = Omit<DataChangeDto, 'entity' | 'action'> & {
  entity: 'game' | 'player' | 'team'
  action: 'created' | 'updated' | 'deleted'
}

// --- Nur im Client ---

/** Ein einzelnes Ergebnis der Historie (aus der kompakten Seite des Servers entpackt). */
export interface ScoreHistoryEntry {
  gameId: number
  /** ISO-Datum (YYYY-MM-DD) */
  playedOn: string
  playerId: number
  playerName: string
  score: number
}

/** Eine Seite der Ergebnis-Historie: alle Ergebnisse ganzer Spiele, chronologisch. */
export interface ScoreHistoryPage {
  items: ScoreHistoryEntry[]
  /** Für die nächste Seite als `after` übergeben; null, wenn es keine weiteren gibt */
  next: string | null
}
