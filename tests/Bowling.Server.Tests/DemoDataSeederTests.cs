using System.Net.Http.Json;
using Bowling.Server.Data;
using Bowling.Server.Domain;
using Bowling.Server.Endpoints;
using Microsoft.AspNetCore.Hosting;
using Microsoft.EntityFrameworkCore;

namespace Bowling.Server.Tests;

public sealed class DemoDataSeederTests : IAsyncLifetime
{
    private static readonly DemoDataOptions Options = new(Seed: 4711, Weeks: 26, EndDate: new DateOnly(2026, 12, 10));

    private readonly List<string> _paths = [];

    public Task InitializeAsync() => Task.CompletedTask;

    public Task DisposeAsync()
    {
        foreach (var path in _paths) File.Delete(path);
        return Task.CompletedTask;
    }

    [Fact]
    public async Task Seeds_empty_database_with_valid_consistent_games()
    {
        await using var db = await CreateDatabaseAsync();

        var result = await DemoDataSeeder.SeedAsync(db, Options);

        Assert.NotNull(result);
        Assert.Equal(3, result.Teams);
        Assert.Equal(11, result.Players);
        Assert.Equal(result.Games, await db.Games.CountAsync());
        Assert.Equal(result.Entries, await db.GameEntries.CountAsync());
        Assert.InRange(result.Games, 26, 80);

        // Gespeicherte Werte passen zu den Würfen (wie beim Speichern über die API).
        var entries = await db.GameEntries.AsNoTracking().Include(e => e.Game).ToListAsync();
        foreach (var entry in entries)
        {
            var score = BowlingScorer.Score(entry.Rolls);
            Assert.Equal((score.Total, score.IsComplete, score.Strikes, score.Spares), (entry.Score, entry.IsComplete, entry.Strikes, entry.Spares));
        }

        // Laufende Spiele: zwei zugleich am letzten Abend und ein vergessenes, das nicht auf der ersten Seite der Liste steht.
        var running = entries.Where(e => !e.IsComplete).Select(e => e.Game).DistinctBy(g => g.Id).ToList();
        var forgottenOn = Options.EndDate!.Value.AddDays(-7 * DemoDataSeeder.ForgottenWeeksAgo);
        Assert.Equal(
            [forgottenOn, Options.EndDate.Value, Options.EndDate.Value],
            running.Select(g => g.PlayedOn).Order());
        var newerDays = entries.Select(e => e.Game.PlayedOn).Distinct().Count(d => d > forgottenOn);
        Assert.True(newerDays >= GameEndpoints.DefaultPageDays, $"nur {newerDays} neuere Spieltage");

        // Zeitraum und realistische Ergebnisse.
        Assert.Equal(Options.EndDate, entries.Max(e => e.Game.PlayedOn));
        Assert.True(entries.Min(e => e.Game.PlayedOn) >= Options.EndDate!.Value.AddDays(-7 * 25));
        var complete = entries.Where(e => e.IsComplete).ToList();
        Assert.InRange(complete.Average(e => e.Score), 100, 170);
        Assert.Contains(complete, e => e.Score >= 180);

        // Unterschiedlich starke Spieler: deutlicher Abstand zwischen bestem und schwächstem Schnitt.
        var averages = complete.GroupBy(e => e.PlayerId).Select(g => g.Average(e => e.Score)).ToList();
        Assert.True(averages.Max() - averages.Min() > 40, $"Spanne der Schnitte: {averages.Min():0}–{averages.Max():0}");

        // Spieler ohne Team gibt es auch.
        Assert.Equal(2, await db.Players.CountAsync(p => p.TeamId == null));
    }

    [Fact]
    public async Task Consistent_players_vary_clearly_less_than_erratic_ones()
    {
        await using var db = await CreateDatabaseAsync();
        await DemoDataSeeder.SeedAsync(db, Options);

        var scores = (await db.GameEntries.AsNoTracking()
                .Where(e => e.IsComplete)
                .Select(e => new { e.Player.Name, e.Score })
                .ToListAsync())
            .GroupBy(e => e.Name)
            .ToDictionary(g => g.Key, g => StandardDeviation(g.Select(e => (double)e.Score).ToList()));

        // Dieter ist sehr konstant, Carla und Emil sehr wechselhaft.
        Assert.True(scores["Dieter"] < 20, $"Dieter: ±{scores["Dieter"]:0.0}");
        Assert.True(scores["Carla"] > 1.6 * scores["Dieter"], $"Carla ±{scores["Carla"]:0.0} vs. Dieter ±{scores["Dieter"]:0.0}");
        Assert.True(scores["Emil"] > 1.6 * scores["Dieter"], $"Emil ±{scores["Emil"]:0.0} vs. Dieter ±{scores["Dieter"]:0.0}");
    }

    private static double StandardDeviation(IReadOnlyList<double> values)
    {
        var mean = values.Average();
        return Math.Sqrt(values.Sum(v => (v - mean) * (v - mean)) / (values.Count - 1));
    }

    [Fact]
    public async Task Same_options_produce_same_data()
    {
        await using var first = await CreateDatabaseAsync();
        await using var second = await CreateDatabaseAsync();

        await DemoDataSeeder.SeedAsync(first, Options);
        await DemoDataSeeder.SeedAsync(second, Options);

        Assert.Equal(await SnapshotAsync(first), await SnapshotAsync(second));
    }

    [Fact]
    public async Task Different_seed_produces_different_games()
    {
        await using var first = await CreateDatabaseAsync();
        await using var second = await CreateDatabaseAsync();

        await DemoDataSeeder.SeedAsync(first, Options);
        await DemoDataSeeder.SeedAsync(second, Options with { Seed = 1 });

        Assert.NotEqual(await SnapshotAsync(first), await SnapshotAsync(second));
    }

    [Fact]
    public async Task Does_nothing_when_database_already_has_data()
    {
        await using var db = await CreateDatabaseAsync();
        db.Players.Add(new Player { Name = "Echt" });
        await db.SaveChangesAsync();

        Assert.Null(await DemoDataSeeder.SeedAsync(db, Options));

        Assert.Equal("Echt", Assert.Single(await db.Players.ToListAsync()).Name);
        Assert.Empty(await db.Teams.ToListAsync());
        Assert.Empty(await db.Games.ToListAsync());
    }

    [Fact]
    public async Task Startup_setting_seeds_database_and_statistics_work()
    {
        await using var factory = new BowlingAppFactory();
        using var client = factory
            .WithWebHostBuilder(b => b.UseSetting(DemoDataSeeder.ConfigKey, "true"))
            .CreateClient();

        var players = await client.GetFromJsonAsync<List<PlayerDto>>("/api/players");
        Assert.Equal(11, players!.Count);

        var teams = await client.GetFromJsonAsync<List<TeamStatsDto>>("/api/stats/teams");
        Assert.Equal(3, teams!.Count);
        Assert.All(teams, t => Assert.True(t.GamesCompleted > 0 && t.DuelsPlayed > 0));

        var frames = await client.GetFromJsonAsync<List<PlayerFrameStatsDto>>("/api/stats/frames");
        Assert.Equal(11, frames!.Count);
    }

    private async Task<BowlingDbContext> CreateDatabaseAsync()
    {
        var path = Path.Combine(Path.GetTempPath(), $"bowling-seed-{Guid.NewGuid():N}.db");
        _paths.Add(path);
        var db = new BowlingDbContext(new DbContextOptionsBuilder<BowlingDbContext>().UseSqlite($"Data Source={path};Pooling=False").Options);
        await db.EnsureSchemaAsync();
        return db;
    }

    private static async Task<string> SnapshotAsync(BowlingDbContext db)
    {
        var rows = await db.GameEntries.AsNoTracking()
            .OrderBy(e => e.GameId).ThenBy(e => e.Position)
            .Select(e => new { e.Game.PlayedOn, e.Player.Name, e.Rolls })
            .ToListAsync();
        return string.Join("\n", rows.Select(r => $"{r.PlayedOn} {r.Name} {string.Join(",", r.Rolls)}"));
    }
}
