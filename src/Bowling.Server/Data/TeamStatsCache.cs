using Bowling.Server.Endpoints;
using Microsoft.EntityFrameworkCore;

namespace Bowling.Server.Data;

/// <summary>
/// Teamvergleich je Zeitraum nach aktueller Teamzugehörigkeit; Spieler ohne Team bleiben außen vor. Ein Durchgang über
/// alle Spielzettel statt einer Suche je Team: Bei 50 Teams und 20 Jahren sonst über eine halbe Sekunde je Aufruf.
/// </summary>
public sealed class TeamStatsCache(IServiceScopeFactory scopes) : RangeCache<IReadOnlyList<TeamStatsDto>>(scopes)
{
    private readonly record struct Row(int GameId, DateOnly PlayedOn, int PlayerId, int TeamId, int Score, int Strikes, int Spares);

    private sealed class Totals
    {
        public int Count, Strikes, Spares, DuelsPlayed, DuelsWon;
        public long Sum;
        public Row? Best;
        public readonly SortedDictionary<DateOnly, (long Sum, int Count)> Days = [];
    }

    protected override async Task<IReadOnlyList<TeamStatsDto>> BuildAsync(BowlingDbContext db, DateOnly? from, DateOnly? to)
    {
        var teams = await db.Teams.AsNoTracking()
            .OrderBy(t => t.Name)
            .Select(t => new { t.Id, t.Name, Players = t.Players.OrderBy(p => p.Name).Select(p => new { p.Id, p.Name }).ToList() })
            .ToListAsync();
        var rows = await db.GameEntries.AsNoTracking()
            .Where(e => e.IsComplete && e.Player.TeamId != null).InRange(from, to)
            .Select(e => new Row(e.GameId, e.Game.PlayedOn, e.PlayerId, e.Player.TeamId!.Value, e.Score, e.Strikes, e.Spares))
            .ToListAsync();

        var totals = teams.ToDictionary(t => t.Id, _ => new Totals());
        var members = new Dictionary<int, (long Sum, int Count)>();
        foreach (var row in rows)
        {
            if (!totals.TryGetValue(row.TeamId, out var t)) continue;
            t.Count++;
            t.Sum += row.Score;
            t.Strikes += row.Strikes;
            t.Spares += row.Spares;
            if (t.Best is not { } best || row.Score > best.Score) t.Best = row; // bei Gleichstand der zuerst gelesene
            var day = t.Days.GetValueOrDefault(row.PlayedOn);
            t.Days[row.PlayedOn] = (day.Sum + row.Score, day.Count + 1);
            var member = members.GetValueOrDefault(row.PlayerId);
            members[row.PlayerId] = (member.Sum + row.Score, member.Count + 1);
        }

        // Duelle: je Spiel der Schnitt jedes beteiligten Teams; gewonnen hat der höchste (Gleichstand: alle besten).
        var byTeam = new Dictionary<int, (long Sum, int Count)>();
        foreach (var game in rows.GroupBy(r => r.GameId))
        {
            byTeam.Clear();
            foreach (var row in game)
            {
                var s = byTeam.GetValueOrDefault(row.TeamId);
                byTeam[row.TeamId] = (s.Sum + row.Score, s.Count + 1);
            }

            if (byTeam.Count < 2) continue;
            var best = byTeam.Values.Max(s => (double)s.Sum / s.Count);
            foreach (var (teamId, s) in byTeam)
            {
                if (!totals.TryGetValue(teamId, out var t)) continue;
                t.DuelsPlayed++;
                if ((double)s.Sum / s.Count == best) t.DuelsWon++;
            }
        }

        return
        [
            .. teams
                .Select(team =>
                {
                    var t = totals[team.Id];
                    // Wer den Bestwert hält, gehört zum Team: Namen dort nachschlagen statt mit jedem Spielzettel zu lesen.
                    var bestBy = t.Best is { } best ? team.Players.First(p => p.Id == best.PlayerId).Name : null;
                    var count = t.Count;
                    return new TeamStatsDto(
                        team.Id,
                        team.Name,
                        [
                            .. team.Players.Select(p => members.TryGetValue(p.Id, out var m)
                                ? new TeamMemberStatsDto(p.Id, p.Name, m.Count, Math.Round((double)m.Sum / m.Count, 1))
                                : new TeamMemberStatsDto(p.Id, p.Name, 0, null)),
                        ],
                        count,
                        count > 0 ? Math.Round((double)t.Sum / count, 1) : null,
                        t.Best?.Score,
                        bestBy,
                        count > 0 ? Math.Round((double)t.Strikes / count, 1) : null,
                        count > 0 ? Math.Round((double)t.Spares / count, 1) : null,
                        t.DuelsPlayed,
                        t.DuelsWon,
                        [.. t.Days.Select(d => new TeamDayDto(d.Key, Math.Round((double)d.Value.Sum / d.Value.Count, 1), d.Value.Count))]);
                })
                .OrderByDescending(t => t.Average ?? -1)
                .ThenBy(t => t.TeamName),
        ];
    }
}
