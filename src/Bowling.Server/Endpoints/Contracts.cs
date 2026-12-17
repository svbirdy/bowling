using Bowling.Server.Domain;

namespace Bowling.Server.Endpoints;

public sealed record InfoDto(
    string HostName,
    string? FullyQualifiedHostName,
    int Port,
    string Url,
    string? DevServerUrl,
    IReadOnlyList<string> IpAddresses,
    string Environment,
    string Framework);

/// <param name="LastPlayedOn">Datum des letzten Spiels (auch laufende); <c>null</c>, wenn der Spieler noch nie gespielt hat.</param>
public sealed record PlayerDto(int Id, string Name, int? TeamId, string? TeamName, DateTime CreatedAtUtc, int GamesPlayed, DateOnly? LastPlayedOn);

/// <summary>Spieler anlegen/ändern. <c>TeamId = null</c> bedeutet: keinem Team zugeordnet.</summary>
public sealed record SavePlayerRequest(string? Name, int? TeamId);

public sealed record TeamMemberDto(int Id, string Name);

public sealed record TeamDto(int Id, string Name, DateTime CreatedAtUtc, IReadOnlyList<TeamMemberDto> Players);

public sealed record SaveTeamRequest(string? Name);

/// <param name="FramesBehind">
/// Mitten im Spiel dazugekommen und reihum mitgespielt: um so viele Frames liegt der Spieler hinter den anderen (die
/// fehlenden wirft er am Ende). 0: von Anfang an dabei oder fehlende Frames sofort nachgeholt. Bestimmt nur, wer am Zug ist.
/// </param>
public sealed record GameEntryDto(
    int PlayerId,
    string PlayerName,
    int Position,
    IReadOnlyList<int> Rolls,
    int Score,
    bool IsComplete,
    int Strikes,
    int Spares,
    int FramesBehind);

public sealed record GameDto(
    int Id,
    DateOnly PlayedOn,
    string? Location,
    string? Notes,
    DateTime CreatedAtUtc,
    DateTime UpdatedAtUtc,
    IReadOnlyList<GameEntryDto> Entries);

/// <summary>Eine Seite der Spieleliste: ganze Spieltage, der neueste zuerst.</summary>
/// <param name="NextBefore">Für die nächste Seite als <c>before</c> übergeben; <c>null</c>, wenn es keine älteren Spiele gibt.</param>
public sealed record GamePageDto(IReadOnlyList<GameDto> Items, DateOnly? NextBefore);

/// <summary>Ein laufendes Spiel mit seiner Nummer am Spieltag.</summary>
/// <param name="Number">
/// Nummer ab 1 unter den Spielen desselben Tages (nach Id), wie in der Spieleliste; mit Spielerfilter unter dessen Spielen.
/// </param>
public sealed record RunningGameDto(GameDto Game, int Number);

/// <summary>Ein Monat mit Spielen, für den Sprung in der Spieleliste.</summary>
/// <param name="Month">Monat als <c>yyyy-MM</c></param>
/// <param name="Days">Anzahl der Spieltage im Monat</param>
/// <param name="Games">Anzahl der Spiele im Monat</param>
public sealed record GameMonthDto(string Month, int Days, int Games);

/// <summary>Vorschläge für ein Spiel: zuletzt verwendete Orte (neueste zuerst) und die Aufstellung des letzten Spiels.</summary>
public sealed record GameSuggestionsDto(IReadOnlyList<string> Locations, IReadOnlyList<TeamMemberDto> LastLineup);

/// <param name="FramesBehind">
/// Reihum mitgespielt nach dem Dazukommen: um so viele Frames liegt der Spieler hinter den anderen, 0 bis 9. Ohne Angabe
/// bleibt der bisherige Wert (neue Spieler: 0).
/// </param>
public sealed record SaveGameEntryRequest(int PlayerId, IReadOnlyList<int>? Rolls, int? FramesBehind = null);

/// <summary>Spiel anlegen/ändern.</summary>
/// <param name="ExpectedUpdatedAtUtc">
/// Beim Ändern: der Stand (<see cref="GameDto.UpdatedAtUtc"/>), auf dem die Änderung beruht. Wurde das Spiel inzwischen
/// anderweitig geändert, antwortet der Server mit 409 und dem aktuellen Spiel. Ohne Angabe wird nicht geprüft.
/// </param>
public sealed record SaveGameRequest(
    DateOnly? PlayedOn,
    string? Location,
    string? Notes,
    IReadOnlyList<SaveGameEntryRequest>? Entries,
    DateTime? ExpectedUpdatedAtUtc = null);

/// <summary>Ein abgeschlossenes Ergebnis eines Spielers in einem Spiel (für Verlaufsdiagramme).</summary>
public sealed record ScoreHistoryEntryDto(int GameId, DateOnly PlayedOn, int PlayerId, string PlayerName, int Score);

/// <summary>Ein Spiel der Ergebnis-Historie.</summary>
/// <param name="Scores">Abwechselnd Spieler-ID und Ergebnis, nach Spielername sortiert.</param>
public sealed record ScoreHistoryGameDto(int GameId, DateOnly PlayedOn, IReadOnlyList<int> Scores);

/// <summary>
/// Eine Seite der Ergebnis-Historie: alle Ergebnisse ganzer Spiele, chronologisch. Kompakt, weil über viele Jahre
/// Hunderttausende Ergebnisse übertragen werden: Datum je Spiel und Name je Spieler nur einmal (halb so viel nach der
/// Kompression wie mit beidem an jedem Ergebnis).
/// </summary>
/// <param name="Players">Namen der vorkommenden Spieler nach ID.</param>
/// <param name="Next">Für die nächste Seite als <c>after</c> übergeben; <c>null</c>, wenn es keine weiteren Spiele gibt.</param>
public sealed record ScoreHistoryPageDto(IReadOnlyDictionary<int, string> Players, IReadOnlyList<ScoreHistoryGameDto> Games, string? Next)
{
    /// <summary>Die Ergebnisse einzeln, in der Reihenfolge der Seite (nicht übertragen).</summary>
    [System.Text.Json.Serialization.JsonIgnore]
    public IReadOnlyList<ScoreHistoryEntryDto> Items =>
        [.. Games.SelectMany(g => Enumerable.Range(0, g.Scores.Count / 2)
            .Select(i => new ScoreHistoryEntryDto(g.GameId, g.PlayedOn, g.Scores[2 * i], Players[g.Scores[2 * i]], g.Scores[2 * i + 1])))];

    public static ScoreHistoryPageDto From(IEnumerable<ScoreHistoryEntryDto> entries, string? next)
    {
        var players = new Dictionary<int, string>();
        var games = new List<ScoreHistoryGameDto>();
        List<int>? scores = null;
        foreach (var e in entries.OrderBy(e => e.PlayedOn).ThenBy(e => e.GameId).ThenBy(e => e.PlayerName))
        {
            players[e.PlayerId] = e.PlayerName;
            if (games.Count == 0 || games[^1].GameId != e.GameId)
            {
                scores = [];
                games.Add(new ScoreHistoryGameDto(e.GameId, e.PlayedOn, scores));
            }

            scores!.Add(e.PlayerId);
            scores.Add(e.Score);
        }

        return new ScoreHistoryPageDto(players, games, next);
    }
}

/// <summary>Auswertung auf Frame-Ebene für einen Spieler (Rohsummen; Quoten berechnet der Client).</summary>
/// <param name="FirstBallCounts">Häufigkeit des ersten Wurfs je Frame, Index = umgeworfene Pins (0–10).</param>
/// <param name="Strikes">Alle Strikes inkl. Bonuswürfe im 10. Frame.</param>
/// <param name="StrikeChances">Würfe auf ein volles Pin-Bild inkl. Bonuswürfe im 10. Frame (10–12 je Spiel).</param>
/// <param name="Spares">Alle Spares inkl. 10. Frame (auch X 7 /).</param>
/// <param name="SpareChances">Würfe auf Restpins inkl. 3. Wurf im 10. Frame nach Strike + Restwurf.</param>
public sealed record PlayerFrameStatsDto(
    int PlayerId,
    string PlayerName,
    int Games,
    IReadOnlyList<FrameTotals> Frames,
    IReadOnlyList<int> FirstBallCounts,
    int Strikes,
    int StrikeChances,
    int Spares,
    int SpareChances,
    ScoreTotalsDto Scores);

/// <summary>Summen der Ergebnisse, aus denen das Spielerprofil Schnitt, Schwankung und Siegquote rechnet.</summary>
/// <param name="Sum">Summe der Punkte aller Spiele.</param>
/// <param name="SumOfSquares">Summe der quadrierten Punkte (für die Standardabweichung).</param>
/// <param name="GamesWithOpponents">Spiele mit mindestens einem weiteren abgeschlossenen Spielzettel.</param>
/// <param name="Wins">Davon gewonnen; bei Gleichstand zählt das Spiel für alle Besten.</param>
public sealed record ScoreTotalsDto(long Sum, long SumOfSquares, int GamesWithOpponents, int Wins);

public sealed record TeamMemberStatsDto(int PlayerId, string PlayerName, int GamesCompleted, double? Average);

/// <summary>Teamschnitt an einem Spieltag (alle abgeschlossenen Spiele der Mitglieder an diesem Datum).</summary>
public sealed record TeamDayDto(DateOnly PlayedOn, double Average, int GamesCompleted);

/// <summary>
/// Statistik eines Teams nach aktueller Teamzugehörigkeit der Spieler.
/// Ein Duell ist ein Spiel, an dem mindestens zwei Teams teilgenommen haben; gewonnen hat das Team mit dem höheren Schnitt
/// (bei Gleichstand alle besten).
/// </summary>
/// <param name="DuelsPlayed">Spiele, an denen mindestens ein weiteres Team teilgenommen hat.</param>
/// <param name="DuelsWon">Davon mit dem höchsten Teamschnitt (Gleichstand zählt für alle Besten).</param>
public sealed record TeamStatsDto(
    int TeamId,
    string TeamName,
    IReadOnlyList<TeamMemberStatsDto> Members,
    int GamesCompleted,
    double? Average,
    int? Best,
    string? BestBy,
    double? StrikesPerGame,
    double? SparesPerGame,
    int DuelsPlayed,
    int DuelsWon,
    IReadOnlyList<TeamDayDto> History);

public sealed record PlayerStatsDto(
    int PlayerId,
    string PlayerName,
    int GamesCompleted,
    double? Average,
    int? Best,
    int? Worst,
    int Strikes,
    int Spares,
    double? StrikesPerGame,
    double? SparesPerGame,
    int Wins,
    DateOnly? LastPlayedOn,
    IReadOnlyList<int> RecentScores);
