using Bowling.Server.Data;
using Bowling.Server.Domain;
using Bowling.Server.Hosting;
using Bowling.Server.Live;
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

        // Spielerstatistik je Zeitraum, zwischengespeichert bis zur nächsten Änderung (wie Rekorde und Frames).
        api.MapGet("/stats", async (BowlingDbContext db, ChangeFeed feed, PlayerStatsCache cache, DateOnly? from, DateOnly? to, CancellationToken ct) =>
        {
            var version = await DataVersion.ReadAsync(db, feed, ct);
            return await cache.GetAsync(version, from, to).WaitAsync(ct);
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

            return TypedResults.Ok(ScoreHistoryPageDto.From(entries, keys.Count > pageSize ? page[^1].ToString() : null));
        }).WithTags("Statistik");

        // Rekorde (Bestenlisten) und Meilensteine über alle abgeschlossenen Spiele, zwischengespeichert bis zur nächsten
        // Änderung. Die Ereignisliste wächst mit der Geschichte: gameId/playerId filtern sie, events begrenzt sie auf die neuesten.
        api.MapGet("/stats/records", async (
            BowlingDbContext db, ChangeFeed feed, RecordBookCache cache, DateOnly? from, DateOnly? to, int? gameId, int? playerId, int? events, CancellationToken ct) =>
        {
            var version = await DataVersion.ReadAsync(db, feed, ct);
            var result = await cache.GetAsync(version, from, to).WaitAsync(ct);

            IEnumerable<MilestoneEvent> selected = result.Events;
            if (gameId is { } gid) selected = selected.Where(e => e.GameId == gid);
            if (playerId is { } pid) selected = selected.Where(e => e.PlayerId == pid);
            if (events is { } limit) selected = selected.TakeLast(Math.Max(0, limit));
            return result with { Events = [.. selected] };
        }).WithTags("Statistik");

        // Teamvergleich nach aktueller Teamzugehörigkeit; Spieler ohne Team bleiben außen vor. Zwischengespeichert wie oben.
        api.MapGet("/stats/teams", async (BowlingDbContext db, ChangeFeed feed, TeamStatsCache cache, DateOnly? from, DateOnly? to, CancellationToken ct) =>
        {
            var version = await DataVersion.ReadAsync(db, feed, ct);
            return await cache.GetAsync(version, from, to).WaitAsync(ct);
        }).WithTags("Statistik");

        // Auswertung je Frame (Punkte, Strike/Spare/offen, erster Wurf) pro Spieler mit abgeschlossenen Spielen.
        api.MapGet("/stats/frames", async (BowlingDbContext db, ChangeFeed feed, FrameStatsCache cache, DateOnly? from, DateOnly? to, CancellationToken ct) =>
        {
            var version = await DataVersion.ReadAsync(db, feed, ct);
            return await cache.GetAsync(version, from, to).WaitAsync(ct);
        }).WithTags("Statistik");

        return api;
    }
}
