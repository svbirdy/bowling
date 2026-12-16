using Bowling.Server.Data;
using Bowling.Server.Domain;
using Bowling.Server.Hosting;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace Bowling.Server.Endpoints;

public static class StatsEndpoints
{
    /// <summary>Spiele je Seite der Ergebnis-Historie, wenn nichts angegeben ist.</summary>
    public const int DefaultHistoryPageGames = 500;

    /// <summary>Höchstens so viele Spiele je Seite. Der Client lädt Seiten genau dieser Größe (HISTORY_PAGE_GAMES in historyCache.ts).</summary>
    public const int MaxHistoryPageGames = 2000;

    /// <summary>Fortsetzungsmarke der Historie: das letzte Spiel der vorigen Seite, als <c>yyyy-MM-dd_Id</c>.</summary>
    private sealed record HistoryCursor(DateOnly PlayedOn, int GameId)
    {
        public override string ToString() => $"{PlayedOn:yyyy-MM-dd}_{GameId}";

        public static bool TryParse(string value, [System.Diagnostics.CodeAnalysis.NotNullWhen(true)] out HistoryCursor? cursor)
        {
            cursor = null;
            var parts = value.Split('_');
            if (parts.Length != 2
                || !DateOnly.TryParseExact(parts[0], "yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture, System.Globalization.DateTimeStyles.None, out var date)
                || !int.TryParse(parts[1], System.Globalization.NumberStyles.None, System.Globalization.CultureInfo.InvariantCulture, out var id))
            {
                return false;
            }

            cursor = new HistoryCursor(date, id);
            return true;
        }
    }

    public static RouteGroupBuilder MapInfoAndStatsEndpoints(this RouteGroupBuilder api)
    {
        api.MapGet("/info", (NetworkInfo network, IWebHostEnvironment env) => new InfoDto(
            network.HostName,
            network.FullyQualifiedHostName,
            network.Port,
            network.Url,
            env.IsDevelopment() ? network.DevServerUrl : null,
            network.IpAddresses,
            env.EnvironmentName,
            System.Runtime.InteropServices.RuntimeInformation.FrameworkDescription)).WithTags("Info");

        api.MapGet("/stats", async (BowlingDbContext db, DateOnly? from, DateOnly? to, CancellationToken ct) =>
        {
            var players = await db.Players.AsNoTracking().OrderBy(p => p.Name).ToListAsync(ct);
            var entries = await db.GameEntries.AsNoTracking()
                .Where(e => e.IsComplete).InRange(from, to)
                .Select(e => new { e.GameId, e.PlayerId, e.Score, e.Strikes, e.Spares, e.Game.PlayedOn })
                .ToListAsync(ct);

            // Sieger je Spiel (nur Spiele mit mehreren Teilnehmern; Gleichstand zählt für alle Besten).
            var winners = entries
                .GroupBy(e => e.GameId)
                .Where(g => g.Count() > 1)
                .SelectMany(g => g.Where(e => e.Score == g.Max(x => x.Score)).Select(e => e.PlayerId))
                .GroupBy(id => id)
                .ToDictionary(g => g.Key, g => g.Count());

            // Einmal nach Spieler gruppieren: je Spieler alle Einträge zu durchsuchen wäre bei Hunderten Spielern und
            // 20 Jahren Spielen (hunderttausende Einträge) zu langsam.
            var byPlayer = entries.ToLookup(e => e.PlayerId);

            return players
                .Select(p =>
                {
                    var own = byPlayer[p.Id]
                        .OrderBy(e => e.PlayedOn).ThenBy(e => e.GameId)
                        .ToList();
                    var count = own.Count;
                    var strikes = own.Sum(e => e.Strikes);
                    var spares = own.Sum(e => e.Spares);

                    return new PlayerStatsDto(
                        p.Id,
                        p.Name,
                        count,
                        count > 0 ? Math.Round(own.Average(e => e.Score), 1) : null,
                        count > 0 ? own.Max(e => e.Score) : null,
                        count > 0 ? own.Min(e => e.Score) : null,
                        strikes,
                        spares,
                        count > 0 ? Math.Round((double)strikes / count, 1) : null,
                        count > 0 ? Math.Round((double)spares / count, 1) : null,
                        winners.GetValueOrDefault(p.Id),
                        count > 0 ? own[^1].PlayedOn : null,
                        own.TakeLast(10).Select(e => e.Score).ToList());
                })
                .OrderByDescending(s => s.Average ?? -1)
                .ThenBy(s => s.PlayerName)
                .ToList();
        }).WithTags("Statistik");

        // Abgeschlossene Ergebnisse in zeitlicher Reihenfolge (z. B. für die Formkurve), seitenweise nach ganzen Spielen:
        // games begrenzt die Spiele je Seite, die nächste Seite folgt mit after = Next (null: keine weiteren).
        api.MapGet("/stats/history", async Task<Results<Ok<ScoreHistoryPageDto>, ValidationProblem>> (
            BowlingDbContext db, DateOnly? from, DateOnly? to, string? after, int? games, CancellationToken ct) =>
        {
            var pageSize = games ?? DefaultHistoryPageGames;
            if (pageSize is < 1 or > MaxHistoryPageGames)
            {
                return TypedResults.ValidationProblem(new Dictionary<string, string[]>
                {
                    ["games"] = [$"Es können 1 bis {MaxHistoryPageGames} Spiele auf einmal geladen werden."],
                });
            }

            HistoryCursor? cursor = null;
            if (after is not null && !HistoryCursor.TryParse(after, out cursor))
            {
                return TypedResults.ValidationProblem(new Dictionary<string, string[]>
                {
                    ["after"] = ["Ungültige Fortsetzungsmarke."],
                });
            }

            // Erst die Spiele der Seite bestimmen (eins mehr, um zu wissen, ob es weitere gibt), dann ihre Ergebnisse.
            var gameQuery = db.Games.AsNoTracking().Where(g => g.Entries.Any(e => e.IsComplete));
            if (from is { } start) gameQuery = gameQuery.Where(g => g.PlayedOn >= start);
            if (to is { } end) gameQuery = gameQuery.Where(g => g.PlayedOn <= end);
            if (cursor is { } c)
            {
                gameQuery = gameQuery.Where(g => g.PlayedOn > c.PlayedOn || (g.PlayedOn == c.PlayedOn && g.Id > c.GameId));
            }

            var keys = await gameQuery
                .OrderBy(g => g.PlayedOn)
                .ThenBy(g => g.Id)
                .Select(g => new HistoryCursor(g.PlayedOn, g.Id))
                .Take(pageSize + 1)
                .ToListAsync(ct);
            var page = keys.Take(pageSize).ToList();
            var ids = page.Select(k => k.GameId).ToList();

            var entries = await db.GameEntries.AsNoTracking()
                .Where(e => e.IsComplete && ids.Contains(e.GameId))
                .Select(e => new ScoreHistoryEntryDto(e.GameId, e.Game.PlayedOn, e.PlayerId, e.Player.Name, e.Score))
                .ToListAsync(ct);

            return TypedResults.Ok(new ScoreHistoryPageDto(
                [.. entries.OrderBy(e => e.PlayedOn).ThenBy(e => e.GameId).ThenBy(e => e.PlayerName)],
                keys.Count > pageSize ? page[^1].ToString() : null));
        }).WithTags("Statistik");

        // Rekorde (Bestenlisten) und Meilensteine über alle abgeschlossenen Spiele.
        // Die Ereignisliste wächst mit der Geschichte: gameId/playerId filtern sie, events begrenzt sie auf die neuesten.
        api.MapGet("/stats/records", async (
            BowlingDbContext db, DateOnly? from, DateOnly? to, int? gameId, int? playerId, int? events, CancellationToken ct) =>
        {
            var entries = await db.GameEntries.AsNoTracking()
                .Where(e => e.IsComplete)
                .Select(e => new RecordInput(e.GameId, e.Game.PlayedOn, e.PlayerId, e.Player.Name, e.Rolls, e.Score, e.Strikes, e.Spares))
                .ToListAsync(ct);
            var result = RecordBook.Build(entries, from, to);

            IEnumerable<MilestoneEvent> selected = result.Events;
            if (gameId is { } gid) selected = selected.Where(e => e.GameId == gid);
            if (playerId is { } pid) selected = selected.Where(e => e.PlayerId == pid);
            if (events is { } limit) selected = selected.TakeLast(Math.Max(0, limit));
            return result with { Events = [.. selected] };
        }).WithTags("Statistik");

        // Teamvergleich nach aktueller Teamzugehörigkeit; Spieler ohne Team bleiben außen vor.
        api.MapGet("/stats/teams", async (BowlingDbContext db, DateOnly? from, DateOnly? to, CancellationToken ct) =>
        {
            var teams = await db.Teams.AsNoTracking()
                .Include(t => t.Players)
                .OrderBy(t => t.Name)
                .ToListAsync(ct);
            var entries = await db.GameEntries.AsNoTracking()
                .Where(e => e.IsComplete && e.Player.TeamId != null).InRange(from, to)
                .Select(e => new { e.GameId, e.Game.PlayedOn, e.PlayerId, PlayerName = e.Player.Name, TeamId = e.Player.TeamId!.Value, e.Score, e.Strikes, e.Spares })
                .ToListAsync(ct);

            // Duelle: je Spiel der Schnitt jedes beteiligten Teams.
            var duels = entries
                .GroupBy(e => e.GameId)
                .Select(g => g.GroupBy(e => e.TeamId).ToDictionary(t => t.Key, t => t.Average(e => e.Score)))
                .Where(byTeam => byTeam.Count > 1)
                .ToList();

            return teams
                .Select(team =>
                {
                    var own = entries.Where(e => e.TeamId == team.Id).ToList();
                    var count = own.Count;
                    var best = own.OrderByDescending(e => e.Score).FirstOrDefault();
                    var played = duels.Where(d => d.ContainsKey(team.Id)).ToList();

                    return new TeamStatsDto(
                        team.Id,
                        team.Name,
                        team.Players
                            .OrderBy(p => p.Name)
                            .Select(p =>
                            {
                                var scores = own.Where(e => e.PlayerId == p.Id).Select(e => e.Score).ToList();
                                return new TeamMemberStatsDto(p.Id, p.Name, scores.Count, scores.Count > 0 ? Math.Round(scores.Average(), 1) : null);
                            })
                            .ToList(),
                        count,
                        count > 0 ? Math.Round(own.Average(e => e.Score), 1) : null,
                        best?.Score,
                        best?.PlayerName,
                        count > 0 ? Math.Round((double)own.Sum(e => e.Strikes) / count, 1) : null,
                        count > 0 ? Math.Round((double)own.Sum(e => e.Spares) / count, 1) : null,
                        played.Count,
                        played.Count(d => d[team.Id] == d.Values.Max()),
                        own.GroupBy(e => e.PlayedOn)
                            .OrderBy(g => g.Key)
                            .Select(g => new TeamDayDto(g.Key, Math.Round(g.Average(e => e.Score), 1), g.Count()))
                            .ToList());
                })
                .OrderByDescending(t => t.Average ?? -1)
                .ThenBy(t => t.TeamName)
                .ToList();
        }).WithTags("Statistik");

        // Auswertung je Frame (Punkte, Strike/Spare/offen, erster Wurf) pro Spieler mit abgeschlossenen Spielen.
        api.MapGet("/stats/frames", async (BowlingDbContext db, DateOnly? from, DateOnly? to, CancellationToken ct) =>
        {
            var entries = await db.GameEntries.AsNoTracking()
                .Where(e => e.IsComplete).InRange(from, to)
                .Select(e => new { e.PlayerId, PlayerName = e.Player.Name, e.Rolls })
                .ToListAsync(ct);

            return entries
                .GroupBy(e => (e.PlayerId, e.PlayerName))
                .Select(g =>
                {
                    var stats = new FrameStatistics();
                    foreach (var e in g) stats.Add(e.Rolls);
                    return new PlayerFrameStatsDto(g.Key.PlayerId, g.Key.PlayerName, stats.Games, stats.Frames, stats.FirstBallCounts, stats.Strikes, stats.StrikeChances, stats.Spares, stats.SpareChances);
                })
                .Where(s => s.Games > 0)
                .OrderBy(s => s.PlayerName)
                .ToList();
        }).WithTags("Statistik");

        return api;
    }
}
