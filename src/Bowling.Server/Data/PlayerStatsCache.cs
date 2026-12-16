using Bowling.Server.Endpoints;
using Microsoft.EntityFrameworkCore;

namespace Bowling.Server.Data;

/// <summary>
/// Spielerstatistik je Zeitraum (Reiter „Übersicht“ und weitere): Schnitt, Bestwerte, Siege und die letzten Ergebnisse.
/// Über 20 Jahre liest sie Hunderttausende Spielzettel; ohne Zwischenspeicher bei jedem Wechsel des Reiters.
/// </summary>
public sealed class PlayerStatsCache(IServiceScopeFactory scopes) : RangeCache<IReadOnlyList<PlayerStatsDto>>(scopes)
{
    /// <summary>So viele letzte Ergebnisse je Spieler (für die Form).</summary>
    public const int RecentScores = 10;

    private readonly record struct Row(int GameId, int PlayerId, int Score, int Strikes, int Spares, DateOnly PlayedOn);

    private sealed class Totals
    {
        public int Count, Best = int.MinValue, Worst = int.MaxValue, Strikes, Spares, Wins;
        public long Sum;
        public DateOnly LastPlayedOn;
        public readonly Queue<int> Recent = new(RecentScores);
    }

    protected override async Task<IReadOnlyList<PlayerStatsDto>> BuildAsync(BowlingDbContext db, DateOnly? from, DateOnly? to)
    {
        var players = await db.Players.AsNoTracking().OrderBy(p => p.Name).Select(p => new { p.Id, p.Name }).ToListAsync();
        var rows = await db.GameEntries.AsNoTracking()
            .Where(e => e.IsComplete).InRange(from, to)
            .Select(e => new Row(e.GameId, e.PlayerId, e.Score, e.Strikes, e.Spares, e.Game.PlayedOn))
            .ToListAsync();

        // Zeitliche Reihenfolge (für die letzten Ergebnisse); ein Spiel steht damit auch am Stück.
        rows.Sort((a, b) => a.PlayedOn != b.PlayedOn ? a.PlayedOn.CompareTo(b.PlayedOn) : a.GameId.CompareTo(b.GameId));

        var totals = new Dictionary<int, Totals>();
        for (var start = 0; start < rows.Count;)
        {
            // Ein Spiel: rows[start..end). Sieger nur bei mehreren Teilnehmern; Gleichstand zählt für alle Besten.
            var end = start;
            var best = int.MinValue;
            while (end < rows.Count && rows[end].GameId == rows[start].GameId) best = Math.Max(best, rows[end++].Score);

            for (var i = start; i < end; i++)
            {
                var row = rows[i];
                if (!totals.TryGetValue(row.PlayerId, out var t)) totals[row.PlayerId] = t = new Totals();
                t.Count++;
                t.Sum += row.Score;
                t.Best = Math.Max(t.Best, row.Score);
                t.Worst = Math.Min(t.Worst, row.Score);
                t.Strikes += row.Strikes;
                t.Spares += row.Spares;
                t.LastPlayedOn = row.PlayedOn;
                if (t.Recent.Count == RecentScores) t.Recent.Dequeue();
                t.Recent.Enqueue(row.Score);
                if (end - start > 1 && row.Score == best) t.Wins++;
            }

            start = end;
        }

        return
        [
            .. players
                .Select(p =>
                {
                    if (!totals.TryGetValue(p.Id, out var t))
                    {
                        return new PlayerStatsDto(p.Id, p.Name, 0, null, null, null, 0, 0, null, null, 0, null, []);
                    }

                    return new PlayerStatsDto(
                        p.Id,
                        p.Name,
                        t.Count,
                        Math.Round((double)t.Sum / t.Count, 1),
                        t.Best,
                        t.Worst,
                        t.Strikes,
                        t.Spares,
                        Math.Round((double)t.Strikes / t.Count, 1),
                        Math.Round((double)t.Spares / t.Count, 1),
                        t.Wins,
                        t.LastPlayedOn,
                        [.. t.Recent]);
                })
                .OrderByDescending(s => s.Average ?? -1)
                .ThenBy(s => s.PlayerName),
        ];
    }
}
