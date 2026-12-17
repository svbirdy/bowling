using System.Net;
using System.Net.Http.Json;
using Bowling.Server.Data;
using Bowling.Server.Domain;
using Bowling.Server.Endpoints;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Bowling.Server.Tests;

/// <summary>Seitenweises Laden der Spieleliste, laufende Spiele, Editor-Vorschläge und begrenzte Meilenstein-Ereignisse.</summary>
public sealed class GameListApiTests : IAsyncLifetime
{
    private static readonly int[] Complete = [.. Enumerable.Repeat(1, 20)];
    private static readonly int[] Unfinished = [10, 10];

    private readonly BowlingAppFactory _factory = new();
    private HttpClient _client = null!;

    public Task InitializeAsync()
    {
        _client = _factory.CreateClient();
        return Task.CompletedTask;
    }

    public async Task DisposeAsync() => await _factory.DisposeAsync();

    [Fact]
    public async Task Pages_contain_whole_game_days_newest_first_until_no_more()
    {
        var anna = await CreatePlayerAsync("Anna");
        var day1 = new DateOnly(2026, 1, 1);
        var day2 = new DateOnly(2026, 1, 2);
        var day3 = new DateOnly(2026, 1, 3);
        var a = await CreateGameAsync(day1, null, (anna.Id, Complete));
        var b = await CreateGameAsync(day2, null, (anna.Id, Complete));
        var c = await CreateGameAsync(day2, null, (anna.Id, Complete));
        var d = await CreateGameAsync(day3, null, (anna.Id, Complete));

        var first = await GetPageAsync("/api/games?days=2");
        Assert.Equal([d.Id, c.Id, b.Id], first.Items.Select(g => g.Id));
        Assert.Equal(day2, first.NextBefore);

        var second = await GetPageAsync($"/api/games?days=2&before={first.NextBefore:yyyy-MM-dd}");
        Assert.Equal([a.Id], second.Items.Select(g => g.Id));
        Assert.Null(second.NextBefore);
    }

    [Fact]
    public async Task Exactly_full_page_has_no_next_page_and_empty_list_is_empty()
    {
        Assert.Empty((await GetPageAsync("/api/games")).Items);

        var anna = await CreatePlayerAsync("Anna");
        await CreateGameAsync(new DateOnly(2026, 1, 1), null, (anna.Id, Complete));
        await CreateGameAsync(new DateOnly(2026, 1, 2), null, (anna.Id, Complete));

        var page = await GetPageAsync("/api/games?days=2");
        Assert.Equal(2, page.Items.Count);
        Assert.Null(page.NextBefore);
    }

    [Fact]
    public async Task Player_filter_counts_only_days_with_that_player()
    {
        var anna = await CreatePlayerAsync("Anna");
        var bernd = await CreatePlayerAsync("Bernd");
        var annaOld = await CreateGameAsync(new DateOnly(2026, 1, 1), null, (anna.Id, Complete));
        await CreateGameAsync(new DateOnly(2026, 1, 2), null, (bernd.Id, Complete));
        var annaNew = await CreateGameAsync(new DateOnly(2026, 1, 3), null, (anna.Id, Complete), (bernd.Id, Complete));

        var page = await GetPageAsync($"/api/games?playerId={anna.Id}&days=2");
        Assert.Equal([annaNew.Id, annaOld.Id], page.Items.Select(g => g.Id));
        Assert.Null(page.NextBefore);
    }

    [Fact]
    public async Task Months_list_game_days_and_games_newest_first()
    {
        var anna = await CreatePlayerAsync("Anna");
        var bernd = await CreatePlayerAsync("Bernd");
        await CreateGameAsync(new DateOnly(2025, 12, 31), null, (anna.Id, Complete));
        await CreateGameAsync(new DateOnly(2026, 3, 2), null, (bernd.Id, Complete));
        await CreateGameAsync(new DateOnly(2026, 3, 2), null, (anna.Id, Complete));
        await CreateGameAsync(new DateOnly(2026, 3, 9), null, (anna.Id, Unfinished));

        var all = (await _client.GetFromJsonAsync<List<GameMonthDto>>("/api/games/months"))!;
        Assert.Equal([new("2026-03", 2, 3), new GameMonthDto("2025-12", 1, 1)], all);

        var ofBernd = (await _client.GetFromJsonAsync<List<GameMonthDto>>($"/api/games/months?playerId={bernd.Id}"))!;
        Assert.Equal([new GameMonthDto("2026-03", 1, 1)], ofBernd);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(GameEndpoints.MaxPageDays + 1)]
    public async Task Invalid_page_size_is_rejected(int days)
    {
        var response = await _client.GetAsync($"/api/games?days={days}");
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Running_games_are_found_regardless_of_age()
    {
        var anna = await CreatePlayerAsync("Anna");
        var old = await CreateGameAsync(new DateOnly(2020, 1, 1), null, (anna.Id, Unfinished));
        await CreateGameAsync(new DateOnly(2026, 1, 1), null, (anna.Id, Complete));

        var running = (await _client.GetFromJsonAsync<List<RunningGameDto>>("/api/games/running"))!;
        Assert.Equal([old.Id], running.Select(r => r.Game.Id));
    }

    [Fact]
    public async Task Running_games_carry_their_number_of_the_day_like_the_list()
    {
        var anna = await CreatePlayerAsync("Anna");
        var bernd = await CreatePlayerAsync("Bernd");
        var day = new DateOnly(2020, 1, 1);
        await CreateGameAsync(day, null, (bernd.Id, Complete));
        await CreateGameAsync(day, null, (anna.Id, Complete));
        var laneA = await CreateGameAsync(day, null, (anna.Id, Unfinished));
        var laneB = await CreateGameAsync(day, null, (bernd.Id, Unfinished));
        var other = await CreateGameAsync(new DateOnly(2020, 1, 2), null, (anna.Id, Unfinished));

        var all = (await _client.GetFromJsonAsync<List<RunningGameDto>>("/api/games/running"))!;
        Assert.Equal([(other.Id, 1), (laneB.Id, 4), (laneA.Id, 3)], all.Select(r => (r.Game.Id, r.Number)));

        // Mit Spielerfilter zählt die Liste nur dessen Spiele.
        var ofAnna = (await _client.GetFromJsonAsync<List<RunningGameDto>>($"/api/games/running?playerId={anna.Id}"))!;
        Assert.Equal([(other.Id, 1), (laneA.Id, 2)], ofAnna.Select(r => (r.Game.Id, r.Number)));
    }

    [Fact]
    public async Task Suggestions_list_recent_locations_and_last_lineup()
    {
        var anna = await CreatePlayerAsync("Anna");
        var bernd = await CreatePlayerAsync("Bernd");
        await CreateGameAsync(new DateOnly(2026, 1, 1), "Bahn 1", (anna.Id, Complete));
        await CreateGameAsync(new DateOnly(2026, 1, 2), "Bahn 2", (anna.Id, Complete));
        await CreateGameAsync(new DateOnly(2026, 1, 3), "Bahn 1", (bernd.Id, Complete), (anna.Id, Complete));
        var current = await CreateGameAsync(new DateOnly(2026, 1, 4), "Bahn 3", (anna.Id, Unfinished));

        var suggestions = (await _client.GetFromJsonAsync<GameSuggestionsDto>($"/api/games/suggestions?excludeGameId={current.Id}"))!;
        Assert.Equal(["Bahn 1", "Bahn 2"], suggestions.Locations);
        Assert.Equal([bernd.Id, anna.Id], suggestions.LastLineup.Select(p => p.Id));
    }

    [Fact]
    public async Task Record_events_can_be_filtered_and_limited()
    {
        var anna = await CreatePlayerAsync("Anna");
        var bernd = await CreatePlayerAsync("Bernd");
        int[] strikes = [.. Enumerable.Repeat(10, 12)];
        var first = await CreateGameAsync(new DateOnly(2026, 1, 1), null, (anna.Id, strikes));
        var second = await CreateGameAsync(new DateOnly(2026, 1, 2), null, (bernd.Id, strikes));

        var all = (await _client.GetFromJsonAsync<RecordBookResult>("/api/stats/records"))!;
        Assert.Contains(all.Events, e => e.GameId == first.Id);
        Assert.Contains(all.Events, e => e.GameId == second.Id);

        var ofGame = (await _client.GetFromJsonAsync<RecordBookResult>($"/api/stats/records?gameId={second.Id}"))!;
        Assert.Equal(all.Events.Where(e => e.GameId == second.Id), ofGame.Events);

        var ofPlayer = (await _client.GetFromJsonAsync<RecordBookResult>($"/api/stats/records?playerId={bernd.Id}&events=2"))!;
        Assert.Equal(2, ofPlayer.Events.Count);
        Assert.All(ofPlayer.Events, e => Assert.Equal(bernd.Id, e.PlayerId));
        Assert.Equal(all.Events.Where(e => e.PlayerId == bernd.Id).TakeLast(2), ofPlayer.Events);
        Assert.Equal(all.Categories.Count, ofPlayer.Categories.Count);
    }

    [Fact]
    public async Task Days_with_many_games_end_the_page_early_but_stay_whole()
    {
        // Vereinsabende mit vielen Bahnen: 70, 25, 25 und 25 Spiele (der neueste Tag zuerst).
        var newest = new DateOnly(2026, 1, 4);
        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<BowlingDbContext>();
            var anna = new Player { Name = "Anna" };
            db.Players.Add(anna);
            foreach (var (day, count) in new[] { (newest, 70), (newest.AddDays(-1), 25), (newest.AddDays(-2), 25), (newest.AddDays(-3), 25) })
            {
                for (var i = 0; i < count; i++)
                {
                    var game = new Game { PlayedOn = day };
                    game.Entries.Add(new GameEntry { Player = anna, Rolls = [.. Complete], Score = 20, IsComplete = true });
                    db.Games.Add(game);
                }
            }

            await db.SaveChangesAsync();
        }

        // Der erste Tag zählt ganz, auch über der Grenze.
        var first = await GetPageAsync("/api/games");
        Assert.Equal(70, first.Items.Count);
        Assert.Equal(newest, first.NextBefore);

        // Danach ganze Tage, solange es höchstens MaxPageGames Spiele bleiben: 25 + 25, nicht 75.
        var second = await GetPageAsync($"/api/games?before={first.NextBefore:yyyy-MM-dd}");
        Assert.Equal(50, second.Items.Count);
        Assert.Equal([newest.AddDays(-1), newest.AddDays(-2)], second.Items.Select(g => g.PlayedOn).Distinct());

        var third = await GetPageAsync($"/api/games?before={second.NextBefore:yyyy-MM-dd}");
        Assert.Equal(25, third.Items.Count);
        Assert.Null(third.NextBefore);
    }

    [Fact]
    public async Task Paging_through_large_history_returns_every_game_exactly_once()
    {
        // Zehn Jahre wöchentlicher Spielabende
        DemoDataResult seeded;
        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<BowlingDbContext>();
            seeded = (await DemoDataSeeder.SeedAsync(db, new DemoDataOptions(Weeks: 520, EndDate: new DateOnly(2026, 12, 10))))!;
        }

        var seen = new List<GameDto>();
        string? before = null;
        var pages = 0;
        do
        {
            var page = await GetPageAsync(before is null ? "/api/games" : $"/api/games?before={before}");
            var days = page.Items.Select(g => g.PlayedOn).Distinct().ToList();
            Assert.InRange(days.Count, 1, GameEndpoints.DefaultPageDays);
            // Ganze Spieltage: kein Tag taucht auf zwei Seiten auf
            Assert.DoesNotContain(seen, g => days.Contains(g.PlayedOn));
            seen.AddRange(page.Items);
            before = page.NextBefore?.ToString("yyyy-MM-dd");
            pages++;
        }
        while (before is not null);

        Assert.Equal(seeded.Games, seen.Count);
        Assert.Equal(seen.Count, seen.Select(g => g.Id).Distinct().Count());
        Assert.Equal(seen.OrderByDescending(g => g.PlayedOn).ThenByDescending(g => g.Id).Select(g => g.Id), seen.Select(g => g.Id));
        var gameDays = seen.Select(g => g.PlayedOn).Distinct().Count();
        Assert.True(gameDays > 300, $"Nur {gameDays} Spieltage – zu wenig für einen Test mit großer Datenmenge.");
        Assert.Equal((gameDays + GameEndpoints.DefaultPageDays - 1) / GameEndpoints.DefaultPageDays, pages);
    }

    [Fact]
    public async Task History_pages_contain_whole_games_and_skip_unfinished_ones()
    {
        var anna = await CreatePlayerAsync("Anna");
        var bernd = await CreatePlayerAsync("Bernd");
        var day = new DateOnly(2026, 1, 1);
        var a = await CreateGameAsync(day, null, (anna.Id, Complete), (bernd.Id, Complete));
        await CreateGameAsync(day, null, (anna.Id, Unfinished)); // ohne abgeschlossenes Ergebnis: zählt nicht
        var b = await CreateGameAsync(day, null, (bernd.Id, Complete), (anna.Id, Unfinished));
        var c = await CreateGameAsync(new DateOnly(2026, 1, 2), null, (anna.Id, Complete));

        var first = await GetHistoryAsync("/api/stats/history?games=2");
        Assert.Equal([(a.Id, anna.Id), (a.Id, bernd.Id), (b.Id, bernd.Id)], first.Items.Select(h => (h.GameId, h.PlayerId)));
        Assert.NotNull(first.Next);

        var second = await GetHistoryAsync($"/api/stats/history?games=2&after={first.Next}");
        Assert.Equal([c.Id], second.Items.Select(h => h.GameId));
        Assert.Null(second.Next);
    }

    [Fact]
    public async Task History_paging_respects_date_range()
    {
        var anna = await CreatePlayerAsync("Anna");
        for (var d = 1; d <= 5; d++) await CreateGameAsync(new DateOnly(2026, 1, d), null, (anna.Id, Complete));

        var dates = new List<DateOnly>();
        string? next = null;
        do
        {
            var page = await GetHistoryAsync($"/api/stats/history?from=2026-01-02&to=2026-01-04&games=1{(next is null ? "" : $"&after={next}")}");
            dates.AddRange(page.Items.Select(h => h.PlayedOn));
            next = page.Next;
        }
        while (next is not null);

        Assert.Equal([new DateOnly(2026, 1, 2), new DateOnly(2026, 1, 3), new DateOnly(2026, 1, 4)], dates);
    }

    [Theory]
    [InlineData("games=0")]
    [InlineData("games=2001")]
    [InlineData("after=gestern")]
    [InlineData("after=2026-01-01_x")]
    public async Task Invalid_history_paging_is_rejected(string query)
    {
        var response = await _client.GetAsync($"/api/stats/history?{query}");
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Paging_through_large_history_returns_every_result_exactly_once()
    {
        int entryCount;
        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<BowlingDbContext>();
            await DemoDataSeeder.SeedAsync(db, new DemoDataOptions(Weeks: 520, EndDate: new DateOnly(2026, 12, 10)));
            entryCount = await db.GameEntries.CountAsync(e => e.IsComplete);
        }

        var whole = await GetHistoryAsync($"/api/stats/history?games={StatsEndpoints.MaxHistoryPageGames}");
        Assert.Null(whole.Next);
        var all = whole.Items;
        Assert.Equal(entryCount, all.Count);

        var paged = new List<ScoreHistoryEntryDto>();
        string? next = null;
        do
        {
            var page = await GetHistoryAsync($"/api/stats/history?games=100{(next is null ? "" : $"&after={next}")}");
            var gamesOnPage = page.Items.Select(h => h.GameId).Distinct().Count();
            if (page.Next is null) Assert.InRange(gamesOnPage, 1, 100);
            else Assert.Equal(100, gamesOnPage);
            paged.AddRange(page.Items);
            next = page.Next;
        }
        while (next is not null);

        Assert.Equal(all, paged);
    }

    [Fact]
    public async Task A_player_who_joins_later_keeps_how_many_frames_he_is_behind()
    {
        var anna = await CreatePlayerAsync("Anna");
        var bert = await CreatePlayerAsync("Bert");
        var game = await CreateGameAsync(new DateOnly(2026, 1, 1), null, (anna.Id, [3, 4, 3, 4, 3, 4]));
        Assert.Equal(0, game.Entries[0].FramesBehind);

        var joined = await PutAsync(game, new SaveGameEntryRequest(anna.Id, [3, 4, 3, 4, 3, 4]), new SaveGameEntryRequest(bert.Id, [], 3));
        Assert.Equal([0, 3], joined.Entries.Select(e => e.FramesBehind));

        // Ohne Angabe bleibt der Wert (etwa aus einem älteren Client)
        var kept = await PutAsync(joined, new SaveGameEntryRequest(anna.Id, [3, 4, 3, 4, 3, 4, 3, 4]), new SaveGameEntryRequest(bert.Id, [5]));
        Assert.Equal([0, 3], kept.Entries.Select(e => e.FramesBehind));
        Assert.Equal(3, (await _client.GetFromJsonAsync<GameDto>($"/api/games/{game.Id}"))!.Entries[1].FramesBehind);

        var tooFar = await _client.PutAsJsonAsync(
            $"/api/games/{game.Id}",
            new SaveGameRequest(kept.PlayedOn, null, null, [new SaveGameEntryRequest(anna.Id, []), new SaveGameEntryRequest(bert.Id, [], 10)]));
        Assert.Equal(HttpStatusCode.BadRequest, tooFar.StatusCode);
        Assert.Contains("entries[1].framesBehind", await tooFar.Content.ReadAsStringAsync());
    }

    private async Task<GameDto> PutAsync(GameDto game, params SaveGameEntryRequest[] entries)
    {
        var response = await _client.PutAsJsonAsync(
            $"/api/games/{game.Id}",
            new SaveGameRequest(game.PlayedOn, game.Location, game.Notes, entries, game.UpdatedAtUtc));
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<GameDto>())!;
    }

    private async Task<ScoreHistoryPageDto> GetHistoryAsync(string url) => (await _client.GetFromJsonAsync<ScoreHistoryPageDto>(url))!;

    private async Task<GamePageDto> GetPageAsync(string url) => (await _client.GetFromJsonAsync<GamePageDto>(url))!;

    private async Task<PlayerDto> CreatePlayerAsync(string name)
    {
        var response = await _client.PostAsJsonAsync("/api/players", new SavePlayerRequest(name, null));
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<PlayerDto>())!;
    }

    private async Task<GameDto> CreateGameAsync(DateOnly playedOn, string? location, params (int PlayerId, int[] Rolls)[] entries)
    {
        var request = new SaveGameRequest(playedOn, location, null, [.. entries.Select(e => new SaveGameEntryRequest(e.PlayerId, e.Rolls))]);
        var response = await _client.PostAsJsonAsync("/api/games", request);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<GameDto>())!;
    }
}
