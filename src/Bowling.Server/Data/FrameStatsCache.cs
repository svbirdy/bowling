using Bowling.Server.Domain;
using Bowling.Server.Endpoints;
using Microsoft.EntityFrameworkCore;

namespace Bowling.Server.Data;

/// <summary>
/// Frame-Statistik je Spieler und Zeitraum (Reiter „Frames“ und „Profil“). Sie wertet jeden Wurf aus: über 20 Jahre
/// eine halbe Sekunde und mehr je Aufruf, ohne Zwischenspeicher bei jedem Wechsel des Reiters.
/// </summary>
public sealed class FrameStatsCache(IServiceScopeFactory scopes) : RangeCache<IReadOnlyList<PlayerFrameStatsDto>>(scopes)
{
    protected override async Task<IReadOnlyList<PlayerFrameStatsDto>> BuildAsync(BowlingDbContext db, DateOnly? from, DateOnly? to)
    {
        var entries = await db.GameEntries.AsNoTracking()
            .Where(e => e.IsComplete).InRange(from, to)
            .Select(e => new { e.PlayerId, PlayerName = e.Player.Name, e.Rolls })
            .ToListAsync();

        return
        [
            .. entries
                .GroupBy(e => (e.PlayerId, e.PlayerName))
                .Select(g =>
                {
                    var stats = new FrameStatistics();
                    foreach (var e in g) stats.Add(e.Rolls);
                    return new PlayerFrameStatsDto(g.Key.PlayerId, g.Key.PlayerName, stats.Games, stats.Frames, stats.FirstBallCounts, stats.Strikes, stats.StrikeChances, stats.Spares, stats.SpareChances);
                })
                .Where(s => s.Games > 0)
                .OrderBy(s => s.PlayerName),
        ];
    }
}
