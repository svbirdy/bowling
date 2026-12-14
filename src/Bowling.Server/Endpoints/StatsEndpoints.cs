using Bowling.Server.Data;
using Bowling.Server.Domain;
using Bowling.Server.Hosting;
using Microsoft.EntityFrameworkCore;

namespace Bowling.Server.Endpoints;

public static class StatsEndpoints
{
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

            return players
                .Select(p =>
                {
                    var own = entries.Where(e => e.PlayerId == p.Id)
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

        // Alle abgeschlossenen Ergebnisse in zeitlicher Reihenfolge, z. B. für die Formkurve.
        api.MapGet("/stats/history", async (BowlingDbContext db, DateOnly? from, DateOnly? to, CancellationToken ct) =>
        {
            var entries = await db.GameEntries.AsNoTracking()
                .Where(e => e.IsComplete).InRange(from, to)
                .Select(e => new ScoreHistoryEntryDto(e.GameId, e.Game.PlayedOn, e.PlayerId, e.Player.Name, e.Score))
                .ToListAsync(ct);

            return entries
                .OrderBy(e => e.PlayedOn)
                .ThenBy(e => e.GameId)
                .ThenBy(e => e.PlayerName)
                .ToList();
        }).WithTags("Statistik");

        // Rekorde (Bestenlisten) und Meilensteine über alle abgeschlossenen Spiele.
        api.MapGet("/stats/records", async (BowlingDbContext db, DateOnly? from, DateOnly? to, CancellationToken ct) =>
        {
            var entries = await db.GameEntries.AsNoTracking()
                .Where(e => e.IsComplete)
                .Select(e => new RecordInput(e.GameId, e.Game.PlayedOn, e.PlayerId, e.Player.Name, e.Rolls, e.Score, e.Strikes, e.Spares))
                .ToListAsync(ct);
            return RecordBook.Build(entries, from, to);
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
