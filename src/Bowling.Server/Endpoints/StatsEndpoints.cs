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

        api.MapGet("/stats", async (BowlingDbContext db, CancellationToken ct) =>
        {
            var players = await db.Players.AsNoTracking().OrderBy(p => p.Name).ToListAsync(ct);
            var entries = await db.GameEntries.AsNoTracking()
                .Where(e => e.IsComplete)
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
        api.MapGet("/stats/history", async (BowlingDbContext db, CancellationToken ct) =>
        {
            var entries = await db.GameEntries.AsNoTracking()
                .Where(e => e.IsComplete)
                .Select(e => new ScoreHistoryEntryDto(e.GameId, e.Game.PlayedOn, e.PlayerId, e.Player.Name, e.Score))
                .ToListAsync(ct);

            return entries
                .OrderBy(e => e.PlayedOn)
                .ThenBy(e => e.GameId)
                .ThenBy(e => e.PlayerName)
                .ToList();
        }).WithTags("Statistik");

        // Auswertung je Frame (Punkte, Strike/Spare/offen, erster Wurf) pro Spieler mit abgeschlossenen Spielen.
        api.MapGet("/stats/frames", async (BowlingDbContext db, CancellationToken ct) =>
        {
            var entries = await db.GameEntries.AsNoTracking()
                .Where(e => e.IsComplete)
                .Select(e => new { e.PlayerId, PlayerName = e.Player.Name, e.Rolls })
                .ToListAsync(ct);

            return entries
                .GroupBy(e => (e.PlayerId, e.PlayerName))
                .Select(g =>
                {
                    var stats = new FrameStatistics();
                    foreach (var e in g) stats.Add(e.Rolls);
                    return new PlayerFrameStatsDto(g.Key.PlayerId, g.Key.PlayerName, stats.Games, stats.Frames, stats.FirstBallCounts);
                })
                .Where(s => s.Games > 0)
                .OrderBy(s => s.PlayerName)
                .ToList();
        }).WithTags("Statistik");

        return api;
    }
}
