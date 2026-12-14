using Bowling.Server.Data;

namespace Bowling.Server.Endpoints;

public static class StatsFilter
{
    /// <summary>
    /// Beschränkt Spielzettel auf Spiele im Zeitraum <paramref name="from"/> bis <paramref name="to"/> (jeweils einschließlich).
    /// Fehlt eine Grenze, ist der Zeitraum auf dieser Seite offen.
    /// </summary>
    public static IQueryable<GameEntry> InRange(this IQueryable<GameEntry> entries, DateOnly? from, DateOnly? to)
    {
        if (from is { } start) entries = entries.Where(e => e.Game.PlayedOn >= start);
        if (to is { } end) entries = entries.Where(e => e.Game.PlayedOn <= end);
        return entries;
    }
}
