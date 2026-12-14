using System.Net;
using System.Net.Http.Json;
using Bowling.Server.Endpoints;

namespace Bowling.Server.Tests;

public sealed class StatsApiTests : IAsyncLifetime
{
    private readonly BowlingAppFactory _factory = new();
    private HttpClient _client = null!;

    public Task InitializeAsync()
    {
        _client = _factory.CreateClient();
        return Task.CompletedTask;
    }

    public async Task DisposeAsync() => await _factory.DisposeAsync();

    [Fact]
    public async Task History_contains_only_complete_games_in_chronological_order()
    {
        var anna = await CreatePlayerAsync("Anna");
        var bernd = await CreatePlayerAsync("Bernd");

        int[] gutter = [.. Enumerable.Repeat(0, 20)];
        int[] allOnes = [.. Enumerable.Repeat(1, 20)];
        int[] unfinished = [10, 10];

        var later = await CreateGameAsync(new DateOnly(2026, 3, 2), (anna.Id, allOnes), (bernd.Id, unfinished));
        var earlier = await CreateGameAsync(new DateOnly(2026, 3, 1), (anna.Id, gutter), (bernd.Id, allOnes));

        var history = (await _client.GetFromJsonAsync<List<ScoreHistoryEntryDto>>("/api/stats/history"))!;

        Assert.Equal(
            [
                (earlier.Id, anna.Id, 0),
                (earlier.Id, bernd.Id, 20),
                (later.Id, anna.Id, 20),
            ],
            history.Select(h => (h.GameId, h.PlayerId, h.Score)).ToList());
        Assert.Equal(new DateOnly(2026, 3, 1), history[0].PlayedOn);
        Assert.Equal("Bernd", history[1].PlayerName);
    }

    [Fact]
    public async Task Frame_stats_are_grouped_per_player_and_skip_unfinished_games()
    {
        var anna = await CreatePlayerAsync("Anna");
        var bernd = await CreatePlayerAsync("Bernd");
        await CreatePlayerAsync("Carla"); // ohne Spiele → nicht in der Auswertung

        int[] perfect = [.. Enumerable.Repeat(10, 12)];
        int[] allSpares = [.. Enumerable.Repeat(5, 21)];

        await CreateGameAsync(new DateOnly(2026, 4, 1), (anna.Id, perfect), (bernd.Id, [10, 10]));
        await CreateGameAsync(new DateOnly(2026, 4, 2), (anna.Id, allSpares));

        var stats = (await _client.GetFromJsonAsync<List<PlayerFrameStatsDto>>("/api/stats/frames"))!;

        var a = Assert.Single(stats);
        Assert.Equal(anna.Id, a.PlayerId);
        Assert.Equal(2, a.Games);
        Assert.Equal(10, a.Frames.Count);
        Assert.All(a.Frames, f => Assert.Equal((1, 1, 0), (f.Strikes, f.Spares, f.Open)));
        Assert.Equal(30 + 15, a.Frames[0].ScoreSum);
        Assert.Equal(10, a.FirstBallCounts[10]);
        Assert.Equal(10, a.FirstBallCounts[5]);
    }

    private async Task<PlayerDto> CreatePlayerAsync(string name)
    {
        var response = await _client.PostAsJsonAsync("/api/players", new SavePlayerRequest(name, null));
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
