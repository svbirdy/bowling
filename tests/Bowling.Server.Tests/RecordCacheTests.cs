using System.Net;
using System.Net.Http.Json;
using Bowling.Server.Data;
using Bowling.Server.Domain;
using Bowling.Server.Endpoints;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Bowling.Server.Tests;

/// <summary>Das Rekordbuch wird zwischengespeichert, aber nach jeder Änderung neu berechnet.</summary>
public sealed class RecordCacheTests : IAsyncLifetime
{
    private readonly BowlingAppFactory _factory = new();
    private HttpClient _client = null!;

    private static readonly int[] Perfect = [.. Enumerable.Repeat(10, 12)];
    private static readonly int[] AllOnes = [.. Enumerable.Repeat(1, 20)];

    public Task InitializeAsync()
    {
        _client = _factory.CreateClient();
        return Task.CompletedTask;
    }

    public async Task DisposeAsync() => await _factory.DisposeAsync();

    private RecordBookCache Cache => _factory.Services.GetRequiredService<RecordBookCache>();

    [Fact]
    public async Task Unchanged_data_is_computed_once_and_each_range_once()
    {
        var anna = await CreatePlayerAsync("Anna");
        await CreateGameAsync(new DateOnly(2026, 5, 1), (anna.Id, AllOnes));
        var before = Cache.Builds;
        var rangesBefore = Cache.RangeBuilds;

        var first = await RecordsAsync();
        var second = await RecordsAsync("?playerId=" + anna.Id);
        await RecordsAsync("?from=2026-01-01");
        await RecordsAsync("?from=2026-01-01&events=1");

        // Die ganze Geschichte einmal, daraus zwei Zeiträume.
        Assert.Equal(before + 1, Cache.Builds);
        Assert.Equal(rangesBefore + 2, Cache.RangeBuilds);
        Assert.Equal(20, first.Categories[0].Top.Single().Value);
        Assert.Equal(first.Players.Single().Milestones, second.Players.Single().Milestones);
    }

    [Fact]
    public async Task Warm_up_computes_the_whole_range_in_advance()
    {
        var anna = await CreatePlayerAsync("Anna");
        await CreateGameAsync(new DateOnly(2026, 5, 1), (anna.Id, AllOnes));

        await Cache.WarmUpAsync();
        var builds = Cache.Builds;
        var ranges = Cache.RangeBuilds;

        Assert.Equal(20, (await RecordsAsync("?events=12")).Categories[0].Top.Single().Value);
        Assert.Equal(builds, Cache.Builds);
        Assert.Equal(ranges, Cache.RangeBuilds);
    }

    [Fact]
    public async Task Changes_through_the_api_are_reflected()
    {
        var anna = await CreatePlayerAsync("Anna");
        var game = await CreateGameAsync(new DateOnly(2026, 5, 1), (anna.Id, AllOnes));
        Assert.Equal(20, (await RecordsAsync()).Categories[0].Top.Single().Value);

        // Würfe geändert
        var update = new SaveGameRequest(game.PlayedOn, null, null, [new SaveGameEntryRequest(anna.Id, Perfect)]);
        Assert.Equal(HttpStatusCode.OK, (await _client.PutAsJsonAsync($"/api/games/{game.Id}", update)).StatusCode);
        Assert.Equal(300, (await RecordsAsync()).Categories[0].Top.Single().Value);

        // Spieler umbenannt
        Assert.Equal(HttpStatusCode.OK, (await _client.PutAsJsonAsync($"/api/players/{anna.Id}", new SavePlayerRequest("Annika", null))).StatusCode);
        Assert.Equal("Annika", (await RecordsAsync()).Categories[0].Top.Single().PlayerName);

        // Spiel gelöscht
        Assert.Equal(HttpStatusCode.NoContent, (await _client.DeleteAsync($"/api/games/{game.Id}")).StatusCode);
        Assert.Empty((await RecordsAsync()).Categories[0].Top);
    }

    [Fact]
    public async Task Changes_directly_in_the_database_are_reflected()
    {
        var anna = await CreatePlayerAsync("Anna");
        await CreateGameAsync(new DateOnly(2026, 5, 1), (anna.Id, AllOnes));
        Assert.Equal("Anna", (await RecordsAsync()).Categories[0].Top.Single().PlayerName);

        // Ohne API (wie Demodaten oder Werkzeuge): kein gemeldeter Änderungszähler, aber ein anderer Fingerabdruck.
        await using (var scope = _factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<BowlingDbContext>();
            await db.Players.Where(p => p.Id == anna.Id).ExecuteUpdateAsync(s => s.SetProperty(p => p.Name, "Anja"));
        }

        Assert.Equal("Anja", (await RecordsAsync()).Categories[0].Top.Single().PlayerName);
    }

    [Fact]
    public async Task Keeps_a_limited_number_of_ranges()
    {
        var anna = await CreatePlayerAsync("Anna");
        await CreateGameAsync(new DateOnly(2026, 5, 1), (anna.Id, AllOnes));

        for (var day = 1; day <= RecordBookCache.MaxRanges + 1; day++) await RecordsAsync($"?from=2026-01-{day:00}");
        var before = Cache.RangeBuilds;
        var builds = Cache.Builds;

        // Der zuletzt berechnete ist noch da, der zuerst berechnete herausgefallen.
        await RecordsAsync($"?from=2026-01-{RecordBookCache.MaxRanges + 1:00}");
        Assert.Equal(before, Cache.RangeBuilds);
        await RecordsAsync("?from=2026-01-01");
        Assert.Equal(before + 1, Cache.RangeBuilds);
        // Der Zeitraum wird neu berechnet, die Geschichte nicht.
        Assert.Equal(builds, Cache.Builds);
    }

    [Fact]
    public async Task Frame_stats_are_computed_once_per_range_until_data_changes()
    {
        var frames = _factory.Services.GetRequiredService<FrameStatsCache>();
        var anna = await CreatePlayerAsync("Anna");
        var game = await CreateGameAsync(new DateOnly(2026, 5, 1), (anna.Id, AllOnes));
        var before = frames.Builds;

        Assert.Equal(0, (await FramesAsync()).Single().Strikes);
        await FramesAsync();
        await FramesAsync("?from=2026-01-01");
        await FramesAsync("?from=2026-01-01");
        Assert.Equal(before + 2, frames.Builds);

        var update = new SaveGameRequest(game.PlayedOn, null, null, [new SaveGameEntryRequest(anna.Id, Perfect)]);
        Assert.Equal(HttpStatusCode.OK, (await _client.PutAsJsonAsync($"/api/games/{game.Id}", update)).StatusCode);
        Assert.Equal(12, (await FramesAsync()).Single().Strikes);
    }

    [Fact]
    public async Task Frame_stats_carry_score_totals_and_wins_for_the_profile()
    {
        var anna = await CreatePlayerAsync("Anna");
        var bert = await CreatePlayerAsync("Bert");
        var carl = await CreatePlayerAsync("Carl");
        await CreateGameAsync(new DateOnly(2026, 5, 1), (anna.Id, AllOnes), (bert.Id, Perfect), (carl.Id, Perfect));
        await CreateGameAsync(new DateOnly(2026, 5, 8), (anna.Id, Perfect));

        var stats = (await FramesAsync()).ToDictionary(s => s.PlayerName, s => s.Scores);

        // Das Spiel allein zählt nicht für Siege; Gleichstand zählt für beide Besten.
        Assert.Equal(new ScoreTotalsDto(320, 20 * 20 + 300 * 300, 1, 0), stats["Anna"]);
        Assert.Equal(new ScoreTotalsDto(300, 300 * 300, 1, 1), stats["Bert"]);
        Assert.Equal(new ScoreTotalsDto(300, 300 * 300, 1, 1), stats["Carl"]);
    }

    [Fact]
    public async Task Player_and_team_stats_are_computed_once_per_range_until_data_changes()
    {
        var players = _factory.Services.GetRequiredService<PlayerStatsCache>();
        var teams = _factory.Services.GetRequiredService<TeamStatsCache>();
        var red = await CreateTeamAsync("Rot");
        var anna = await CreatePlayerAsync("Anna", red.Id);
        var game = await CreateGameAsync(new DateOnly(2026, 5, 1), (anna.Id, AllOnes));
        var (playersBefore, teamsBefore) = (players.Builds, teams.Builds);

        Assert.Equal(20, (await StatsAsync()).Single().Best);
        await StatsAsync();
        await StatsAsync("?from=2026-01-01");
        Assert.Equal(20, (await TeamStatsAsync()).Single().Best);
        await TeamStatsAsync();
        Assert.Equal(playersBefore + 2, players.Builds);
        Assert.Equal(teamsBefore + 1, teams.Builds);

        var update = new SaveGameRequest(game.PlayedOn, null, null, [new SaveGameEntryRequest(anna.Id, Perfect)]);
        Assert.Equal(HttpStatusCode.OK, (await _client.PutAsJsonAsync($"/api/games/{game.Id}", update)).StatusCode);
        Assert.Equal(300, (await StatsAsync()).Single().Best);
        Assert.Equal(300, (await TeamStatsAsync()).Single().Best);
    }

    [Fact]
    public async Task Team_stats_follow_teams_changed_directly_in_the_database()
    {
        var red = await CreateTeamAsync("Rot");
        var blue = await CreateTeamAsync("Blau");
        var anna = await CreatePlayerAsync("Anna", red.Id);
        await CreateGameAsync(new DateOnly(2026, 5, 1), (anna.Id, AllOnes));
        Assert.Equal(1, (await TeamStatsAsync()).Single(t => t.TeamId == red.Id).GamesCompleted);

        // Ohne API: weder Spiele noch Spielernamen ändern sich, nur Teamname und Zugehörigkeit.
        await using (var scope = _factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<BowlingDbContext>();
            await db.Teams.Where(t => t.Id == red.Id).ExecuteUpdateAsync(s => s.SetProperty(t => t.Name, "Rubin"));
        }

        Assert.Equal("Rubin", (await TeamStatsAsync()).Single(t => t.TeamId == red.Id).TeamName);

        await using (var scope = _factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<BowlingDbContext>();
            await db.Players.Where(p => p.Id == anna.Id).ExecuteUpdateAsync(s => s.SetProperty(p => p.TeamId, blue.Id));
        }

        var stats = await TeamStatsAsync();
        Assert.Equal(0, stats.Single(t => t.TeamId == red.Id).GamesCompleted);
        Assert.Equal(1, stats.Single(t => t.TeamId == blue.Id).GamesCompleted);
    }

    private async Task<List<PlayerStatsDto>> StatsAsync(string query = "") =>
        (await _client.GetFromJsonAsync<List<PlayerStatsDto>>("/api/stats" + query))!;

    private async Task<List<TeamStatsDto>> TeamStatsAsync(string query = "") =>
        (await _client.GetFromJsonAsync<List<TeamStatsDto>>("/api/stats/teams" + query))!;

    private async Task<TeamDto> CreateTeamAsync(string name)
    {
        var response = await _client.PostAsJsonAsync("/api/teams", new SaveTeamRequest(name));
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<TeamDto>())!;
    }

    private async Task<List<PlayerFrameStatsDto>> FramesAsync(string query = "") =>
        (await _client.GetFromJsonAsync<List<PlayerFrameStatsDto>>("/api/stats/frames" + query))!;

    private async Task<RecordBookResult> RecordsAsync(string query = "") =>
        (await _client.GetFromJsonAsync<RecordBookResult>("/api/stats/records" + query))!;

    private async Task<PlayerDto> CreatePlayerAsync(string name, int? teamId = null)
    {
        var response = await _client.PostAsJsonAsync("/api/players", new SavePlayerRequest(name, teamId));
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<PlayerDto>())!;
    }

    private async Task<GameDto> CreateGameAsync(DateOnly playedOn, params (int PlayerId, int[] Rolls)[] entries)
    {
        var request = new SaveGameRequest(playedOn, null, null, [.. entries.Select(e => new SaveGameEntryRequest(e.PlayerId, e.Rolls))]);
        var response = await _client.PostAsJsonAsync("/api/games", request);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<GameDto>())!;
    }
}
