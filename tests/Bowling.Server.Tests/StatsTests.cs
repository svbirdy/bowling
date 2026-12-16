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

        var history = (await _client.GetFromJsonAsync<ScoreHistoryPageDto>("/api/stats/history"))!.Items;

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
    public async Task History_sends_date_per_game_and_name_per_player_only_once()
    {
        var anna = await CreatePlayerAsync("Anna");
        var bernd = await CreatePlayerAsync("Bernd");
        int[] allOnes = [.. Enumerable.Repeat(1, 20)];
        var first = await CreateGameAsync(new DateOnly(2026, 3, 1), (bernd.Id, allOnes), (anna.Id, allOnes));
        await CreateGameAsync(new DateOnly(2026, 3, 8), (anna.Id, allOnes));

        var json = System.Text.Json.Nodes.JsonNode.Parse(await _client.GetStringAsync("/api/stats/history"))!;

        Assert.Null(json["items"]);
        Assert.Equal("Anna", (string?)json["players"]![anna.Id.ToString()]);
        Assert.Equal(2, json["players"]!.AsObject().Count);
        var game = json["games"]![0]!;
        Assert.Equal(first.Id, (int)game["gameId"]!);
        Assert.Equal("2026-03-01", (string?)game["playedOn"]);
        // Nach Name: Anna vor Bernd
        Assert.Equal([anna.Id, 20, bernd.Id, 20], game["scores"]!.AsArray().Select(n => (int)n!));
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
        // Quoten-Rohwerte inkl. 10. Frame: 300er = 12/12 Strikes; Spare-Spiel = 10 Strike- und 10 Spare-Chancen (+1 Bonuswurf auf volle Pins).
        Assert.Equal((12, 12 + 11, 10, 10), (a.Strikes, a.StrikeChances, a.Spares, a.SpareChances));
    }

    [Fact]
    public async Task Team_stats_use_current_membership_and_count_duels()
    {
        var red = await CreateTeamAsync("Rot");
        var blue = await CreateTeamAsync("Blau");
        var empty = await CreateTeamAsync("Leer");
        var anna = await CreatePlayerAsync("Anna", red.Id);
        var bernd = await CreatePlayerAsync("Bernd", red.Id);
        var carla = await CreatePlayerAsync("Carla", blue.Id);
        var dieter = await CreatePlayerAsync("Dieter"); // ohne Team → zählt nirgends

        static int[] Pins(int perRoll) => [.. Enumerable.Repeat(perRoll, 20)]; // Ergebnis = 20 × perRoll

        // Rot (40 + 0) / 2 = 20 gegen Blau 20 → Gleichstand, beide gewinnen.
        await CreateGameAsync(new DateOnly(2026, 5, 1), (anna.Id, Pins(2)), (bernd.Id, Pins(0)), (carla.Id, Pins(1)), (dieter.Id, Pins(3)));
        // Nur Rot beteiligt → kein Duell.
        await CreateGameAsync(new DateOnly(2026, 5, 1), (anna.Id, Pins(3)));
        // Rot 20 gegen Blau 40 → Blau gewinnt.
        await CreateGameAsync(new DateOnly(2026, 5, 2), (bernd.Id, Pins(1)), (carla.Id, Pins(2)));

        var stats = (await _client.GetFromJsonAsync<List<TeamStatsDto>>("/api/stats/teams"))!;

        Assert.Equal([blue.Id, red.Id, empty.Id], stats.Select(t => t.TeamId));

        var b = stats[0];
        Assert.Equal((2, 30.0, 40, "Carla", 2, 2), (b.GamesCompleted, b.Average, b.Best, b.BestBy, b.DuelsPlayed, b.DuelsWon));

        var r = stats[1];
        Assert.Equal((4, 30.0, 60, "Anna", 2, 1), (r.GamesCompleted, r.Average, r.Best, r.BestBy, r.DuelsPlayed, r.DuelsWon));
        Assert.Equal([("Anna", 2, (double?)50.0), ("Bernd", 2, 10.0)], r.Members.Select(m => (m.PlayerName, m.GamesCompleted, m.Average)));
        Assert.Equal(
            [(new DateOnly(2026, 5, 1), 33.3, 3), (new DateOnly(2026, 5, 2), 20.0, 1)],
            r.History.Select(h => (h.PlayedOn, h.Average, h.GamesCompleted)));

        var e = stats[2];
        Assert.Equal((0, (double?)null, 0), (e.GamesCompleted, e.Average, e.DuelsPlayed));
        Assert.Empty(e.Members);
    }

    [Fact]
    public async Task Records_endpoint_returns_top_lists_and_milestones()
    {
        var anna = await CreatePlayerAsync("Anna");
        await CreateGameAsync(new DateOnly(2026, 7, 1), (anna.Id, [.. Enumerable.Repeat(10, 12)]));
        await CreateGameAsync(new DateOnly(2026, 7, 2), (anna.Id, [10, 10])); // unvollständig → zählt nicht

        var records = (await _client.GetFromJsonAsync<Bowling.Server.Domain.RecordBookResult>("/api/stats/records"))!;

        Assert.Equal(["best-game", "most-strikes", "best-series", "strike-streak", "most-spares", "best-evening"], records.Categories.Select(c => c.Key));
        Assert.Equal(300, records.Categories[0].Top.Single().Value);
        Assert.Contains(records.Events, e => e.Key == "score-250" && e.PlayerId == anna.Id);
        Assert.Equal(1, records.Players.Single().Games);
    }

    [Fact]
    public async Task Date_range_filters_all_statistics()
    {
        var team = await CreateTeamAsync("Rot");
        var anna = await CreatePlayerAsync("Anna", team.Id);
        await CreateGameAsync(new DateOnly(2026, 1, 10), (anna.Id, [.. Enumerable.Repeat(1, 20)])); // 20
        await CreateGameAsync(new DateOnly(2026, 2, 10), (anna.Id, [.. Enumerable.Repeat(2, 20)])); // 40
        await CreateGameAsync(new DateOnly(2026, 3, 10), (anna.Id, [.. Enumerable.Repeat(3, 20)])); // 60

        const string range = "from=2026-02-01&to=2026-02-28";

        var stats = (await _client.GetFromJsonAsync<List<PlayerStatsDto>>($"/api/stats?{range}"))!;
        Assert.Equal((1, 40.0), (stats.Single().GamesCompleted, stats.Single().Average));

        var history = (await _client.GetFromJsonAsync<ScoreHistoryPageDto>($"/api/stats/history?{range}"))!.Items;
        Assert.Equal([40], history.Select(h => h.Score));

        var frames = (await _client.GetFromJsonAsync<List<PlayerFrameStatsDto>>($"/api/stats/frames?{range}"))!;
        Assert.Equal(1, frames.Single().Games);

        var teams = (await _client.GetFromJsonAsync<List<TeamStatsDto>>($"/api/stats/teams?{range}"))!;
        Assert.Equal((1, 40.0), (teams.Single().GamesCompleted, teams.Single().Average));

        var records = (await _client.GetFromJsonAsync<Bowling.Server.Domain.RecordBookResult>($"/api/stats/records?{range}"))!;
        Assert.Equal(40, records.Categories[0].Top.Single().Value);

        // Offene Grenzen: nur "from" bzw. nur "to".
        Assert.Equal([40, 60], (await _client.GetFromJsonAsync<ScoreHistoryPageDto>("/api/stats/history?from=2026-02-10"))!.Items.Select(h => h.Score));
        Assert.Equal([20, 40], (await _client.GetFromJsonAsync<ScoreHistoryPageDto>("/api/stats/history?to=2026-02-10"))!.Items.Select(h => h.Score));
    }

    private async Task<TeamDto> CreateTeamAsync(string name)
    {
        var response = await _client.PostAsJsonAsync("/api/teams", new SaveTeamRequest(name));
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<TeamDto>())!;
    }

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
