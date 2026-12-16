using Bowling.Server.Domain;
using Bowling.Server.Endpoints;
using Microsoft.EntityFrameworkCore;

namespace Bowling.Server.Data;

/// <summary>
/// Frame-Statistik je Spieler und Zeitraum (Reiter „Frames“ und „Profil“), dazu die Summen fürs Spielerprofil. Sie wertet jeden Wurf aus: über 20 Jahre
/// eine halbe Sekunde und mehr je Aufruf, ohne Zwischenspeicher bei jedem Wechsel des Reiters.
/// </summary>
public sealed class FrameStatsCache(IServiceScopeFactory scopes) : RangeCache<IReadOnlyList<PlayerFrameStatsDto>>(scopes)
{
    protected override async Task<IReadOnlyList<PlayerFrameStatsDto>> BuildAsync(BowlingDbContext db, DateOnly? from, DateOnly? to)
    {
        var entries = await db.GameEntries.AsNoTracking()
            .Where(e => e.IsComplete).InRange(from, to)
            .Select(e => new { e.GameId, e.PlayerId, PlayerName = e.Player.Name, e.Rolls, e.Score })
            .ToListAsync();

        // Siege: je Spiel mit mindestens zwei Spielzetteln gewinnen alle mit dem besten Ergebnis.
        var wins = new Dictionary<int, (int Played, int Won)>();
        foreach (var game in entries.GroupBy(e => e.GameId))
        {
            if (game.Count() < 2) continue;
            var best = game.Max(e => e.Score);
            foreach (var e in game)
            {
                var (played, won) = wins.GetValueOrDefault(e.PlayerId);
                wins[e.PlayerId] = (played + 1, won + (e.Score == best ? 1 : 0));
            }
        }

        return
        [
            .. entries
                .GroupBy(e => (e.PlayerId, e.PlayerName))
                .Select(g =>
                {
                    var stats = new FrameStatistics();
                    long sum = 0, squares = 0;
                    foreach (var e in g)
                    {
                        if (!stats.Add(e.Rolls)) continue;
                        sum += e.Score;
                        squares += (long)e.Score * e.Score;
                    }

                    var (played, won) = wins.GetValueOrDefault(g.Key.PlayerId);
                    return new PlayerFrameStatsDto(
                        g.Key.PlayerId, g.Key.PlayerName, stats.Games, stats.Frames, stats.FirstBallCounts, stats.Strikes, stats.StrikeChances, stats.Spares, stats.SpareChances,
                        new ScoreTotalsDto(sum, squares, played, won));
                })
                .Where(s => s.Games > 0)
                .OrderBy(s => s.PlayerName),
        ];
    }
}
