using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Bowling.Server.Endpoints;
using Bowling.Server.Live;
using Microsoft.Data.Sqlite;
using Microsoft.Extensions.DependencyInjection;

namespace Bowling.Server.Tests;

/// <summary>Konfliktprüfung beim Ändern eines Spiels und der Änderungsstrom unter /api/events.</summary>
public sealed class LiveUpdateApiTests : IAsyncLifetime
{
    private static readonly int[] Unfinished = [10, 10];
    private static readonly int[] MoreRolls = [10, 10, 10];
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(10);

    private readonly BowlingAppFactory _factory = new();
    private HttpClient _client = null!;

    public Task InitializeAsync()
    {
        _client = _factory.CreateClient();
        return Task.CompletedTask;
    }

    public async Task DisposeAsync() => await _factory.DisposeAsync();

    [Fact]
    public async Task Update_with_current_version_succeeds_and_advances_the_version()
    {
        var game = await CreateGameAsync();

        var response = await UpdateAsync(game, MoreRolls, game.UpdatedAtUtc);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var saved = (await response.Content.ReadFromJsonAsync<GameDto>())!;
        Assert.True(saved.UpdatedAtUtc > game.UpdatedAtUtc);
        Assert.Equal(MoreRolls, saved.Entries[0].Rolls);
    }

    [Fact]
    public async Task Update_with_stale_version_is_rejected_with_the_current_game()
    {
        var game = await CreateGameAsync();
        var first = await UpdateAsync(game, MoreRolls, game.UpdatedAtUtc);
        Assert.Equal(HttpStatusCode.OK, first.StatusCode);

        // Zweites Gerät kennt noch den alten Stand
        var second = await UpdateAsync(game, [1, 2], game.UpdatedAtUtc);

        Assert.Equal(HttpStatusCode.Conflict, second.StatusCode);
        var current = (await second.Content.ReadFromJsonAsync<GameDto>())!;
        Assert.Equal(MoreRolls, current.Entries[0].Rolls);
        var stored = await _client.GetFromJsonAsync<GameDto>($"/api/games/{game.Id}");
        Assert.Equal(MoreRolls, stored!.Entries[0].Rolls);
    }

    [Fact]
    public async Task Version_written_as_utc_or_with_offset_matches()
    {
        var game = await CreateGameAsync();
        var utc = DateTime.SpecifyKind(game.UpdatedAtUtc, DateTimeKind.Utc);

        Assert.Equal(HttpStatusCode.OK, (await UpdateAsync(game, Unfinished, utc)).StatusCode);

        var saved = await _client.GetFromJsonAsync<GameDto>($"/api/games/{game.Id}");
        var local = DateTime.SpecifyKind(saved!.UpdatedAtUtc, DateTimeKind.Utc).ToLocalTime();
        Assert.Equal(HttpStatusCode.OK, (await UpdateAsync(game, MoreRolls, local)).StatusCode);
    }

    [Fact]
    public async Task Update_without_version_is_not_checked()
    {
        var game = await CreateGameAsync();
        Assert.Equal(HttpStatusCode.OK, (await UpdateAsync(game, MoreRolls, game.UpdatedAtUtc)).StatusCode);

        Assert.Equal(HttpStatusCode.OK, (await UpdateAsync(game, [1, 2], null)).StatusCode);
    }

    [Fact]
    public async Task Simultaneous_updates_from_the_same_version_let_exactly_one_win()
    {
        var game = await CreateGameAsync();

        var responses = await Task.WhenAll(Enumerable.Range(0, 4).Select(i => UpdateAsync(game, [i, 0], game.UpdatedAtUtc)));

        Assert.Single(responses, r => r.StatusCode == HttpStatusCode.OK);
        Assert.Equal(3, responses.Count(r => r.StatusCode == HttpStatusCode.Conflict));
    }

    [Fact]
    public async Task Simultaneous_updates_while_the_database_is_being_read_never_lose_a_change()
    {
        // Wie im Betrieb: Eine Auswertung liest gerade (hält eine Lesesperre), zwei Geräte ändern dasselbe Spiel vom selben
        // Stand aus – eines die Notizen, eines die Würfe. Früher lief die Notiz-Änderung ohne Transaktion; an der
        // Lesesperre setzte SQLite sie zurück und führte sie neu aus, nachdem die andere Änderung gespeichert war. Sie traf
        // dann keine Zeile mehr, meldete aber trotzdem Erfolg: beide 200, die Notiz verloren.
        for (var round = 0; round < 5; round++)
        {
            var game = await CreateGameAsync();
            var entry = game.Entries[0];

            await using var reader = new SqliteConnection($"Data Source={_factory.DatabasePath};Pooling=False");
            await reader.OpenAsync();
            await using var read = reader.BeginTransaction(deferred: true);
            await using (var command = reader.CreateCommand())
            {
                command.Transaction = read;
                command.CommandText = "SELECT COUNT(*) FROM Games";
                await command.ExecuteScalarAsync();
            }

            var notes = _client.PutAsJsonAsync($"/api/games/{game.Id}", new SaveGameRequest(
                game.PlayedOn, game.Location, "Notiz", [new SaveGameEntryRequest(entry.PlayerId, entry.Rolls)], game.UpdatedAtUtc));
            await Task.Delay(100);
            var rolls = UpdateAsync(game, MoreRolls, game.UpdatedAtUtc);
            await Task.Delay(300);
            await read.CommitAsync();
            var responses = await Task.WhenAll(notes, rolls);

            Assert.Single(responses, r => r.StatusCode == HttpStatusCode.OK);
            Assert.Single(responses, r => r.StatusCode == HttpStatusCode.Conflict);
            // Was der Gewinner gemeldet bekam, steht auch so in der Datenbank.
            var winner = (await responses.Single(r => r.IsSuccessStatusCode).Content.ReadFromJsonAsync<GameDto>())!;
            var stored = (await _client.GetFromJsonAsync<GameDto>($"/api/games/{game.Id}"))!;
            Assert.Equal(winner.Notes, stored.Notes);
            Assert.Equal(winner.Entries[0].Rolls, stored.Entries[0].Rolls);
            Assert.Equal(winner.UpdatedAtUtc, stored.UpdatedAtUtc);
        }
    }

    [Fact]
    public async Task Simultaneously_created_players_with_the_same_name_get_one_created_and_otherwise_conflict()
    {
        for (var round = 0; round < 5; round++)
        {
            var name = $"Doppelt {Guid.NewGuid():N}";
            var responses = await Task.WhenAll(Enumerable.Range(0, 6)
                .Select(_ => _client.PostAsJsonAsync("/api/players", new SavePlayerRequest(name, null))));

            Assert.Single(responses, r => r.StatusCode == HttpStatusCode.Created);
            Assert.Equal(5, responses.Count(r => r.StatusCode == HttpStatusCode.Conflict));
        }
    }

    [Fact]
    public async Task Deleting_a_player_while_another_device_adds_him_to_a_game_never_fails_with_a_server_error()
    {
        for (var round = 0; round < 10; round++)
        {
            var game = await CreateGameAsync();
            var player = (await (await _client.PostAsJsonAsync("/api/players", new SavePlayerRequest($"Neu {Guid.NewGuid():N}", null)))
                .Content.ReadFromJsonAsync<PlayerDto>())!;
            SaveGameEntryRequest[] entries = [new(game.Entries[0].PlayerId, game.Entries[0].Rolls), new(player.Id, [])];

            var add = _client.PutAsJsonAsync($"/api/games/{game.Id}",
                new SaveGameRequest(game.PlayedOn, game.Location, game.Notes, entries, game.UpdatedAtUtc));
            var delete = _client.DeleteAsync($"/api/players/{player.Id}");
            var (added, deleted) = (await add, await delete);

            // Entweder steht er im Spiel und bleibt, oder er ist gelöscht und das Spiel wurde ohne ihn abgelehnt.
            Assert.True(
                (added.StatusCode == HttpStatusCode.OK && deleted.StatusCode == HttpStatusCode.Conflict)
                || (added.StatusCode == HttpStatusCode.BadRequest && deleted.StatusCode == HttpStatusCode.NoContent),
                $"Spiel {added.StatusCode}, Löschen {deleted.StatusCode}");
        }
    }

    [Fact]
    public async Task Event_stream_reports_changes_with_their_origin()
    {
        using var stream = await OpenEventsAsync();
        Assert.Equal("ready", (await stream.NextAsync()).Event);

        var created = await CreateGameAsync(clientId: "tab-1");
        await UpdateAsync(created, MoreRolls, created.UpdatedAtUtc);
        Assert.Equal(HttpStatusCode.NoContent, (await _client.DeleteAsync($"/api/games/{created.Id}")).StatusCode);

        var events = new List<DataChangeDto>();
        for (var i = 0; i < 4; i++)
        {
            var item = await stream.NextAsync();
            Assert.Equal("change", item.Event);
            events.Add(JsonSerializer.Deserialize<DataChangeDto>(item.Data, Json)!);
        }

        // Spieler anlegen (für das Spiel), Spiel anlegen, ändern, löschen
        Assert.Equal(["player/created", "game/created", "game/updated", "game/deleted"], events.Select(e => $"{e.Entity}/{e.Action}"));
        Assert.Equal("tab-1", events[1].Origin);
        Assert.Null(events[2].Origin);
        Assert.Equal(created.Id, events[3].Id);
        Assert.NotNull(events[2].UpdatedAtUtc);
        Assert.True(events[2].UpdatedAtUtc > created.UpdatedAtUtc);
    }

    [Fact]
    public async Task Only_changes_to_finished_results_are_flagged_as_affecting_results()
    {
        using var stream = await OpenEventsAsync();
        Assert.Equal("ready", (await stream.NextAsync()).Event);
        int[] complete = [.. Enumerable.Repeat(1, 20)];
        int[] completeOther = [.. Enumerable.Repeat(2, 20)];

        var game = await CreateGameAsync(); // Spieler anlegen: nein, laufendes Spiel anlegen: nein
        var current = game.UpdatedAtUtc;
        async Task<DateTime> Put(int[] rolls, DateOnly? playedOn = null)
        {
            var response = await _client.PutAsJsonAsync($"/api/games/{game.Id}", new SaveGameRequest(
                playedOn ?? game.PlayedOn, null, null, [new SaveGameEntryRequest(game.Entries[0].PlayerId, rolls)], current));
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            return current = (await response.Content.ReadFromJsonAsync<GameDto>())!.UpdatedAtUtc;
        }

        await Put(MoreRolls);                                 // weiterer Wurf: nein
        await Put(complete);                                  // Spiel beendet: ja
        await Put(complete);                                  // nichts geändert: nein
        await Put(completeOther);                             // Würfe korrigiert: ja
        await Put(completeOther, new DateOnly(2026, 1, 2));   // Datum geändert: ja
        await Put(Unfinished);                                // wieder offen: ja
        Assert.Equal(HttpStatusCode.NoContent, (await _client.DeleteAsync($"/api/games/{game.Id}")).StatusCode); // laufend gelöscht: nein

        var flags = new List<bool>();
        for (var i = 0; i < 9; i++)
        {
            var item = await stream.NextAsync();
            flags.Add(JsonSerializer.Deserialize<DataChangeDto>(item.Data, Json)!.AffectsResults);
        }

        Assert.Equal([false, false, false, true, false, true, true, true, false], flags);
    }

    [Fact]
    public async Task Closing_the_stream_unsubscribes()
    {
        var feed = _factory.Services.GetRequiredService<ChangeFeed>();
        using (var stream = await OpenEventsAsync())
        {
            Assert.Equal("ready", (await stream.NextAsync()).Event);
            Assert.Equal(1, feed.SubscriberCount);
        }

        var deadline = DateTime.UtcNow + Timeout;
        while (feed.SubscriberCount > 0 && DateTime.UtcNow < deadline) await Task.Delay(20);
        Assert.Equal(0, feed.SubscriberCount);
    }

    private async Task<GameDto> CreateGameAsync(string? clientId = null)
    {
        var player = await _client.PostAsJsonAsync("/api/players", new SavePlayerRequest($"Spieler {Guid.NewGuid():N}", null));
        var playerId = (await player.Content.ReadFromJsonAsync<PlayerDto>())!.Id;

        using var request = new HttpRequestMessage(HttpMethod.Post, "/api/games")
        {
            Content = JsonContent.Create(new SaveGameRequest(new DateOnly(2026, 1, 1), null, null, [new SaveGameEntryRequest(playerId, Unfinished)])),
        };
        if (clientId is not null) request.Headers.Add(ChangeFeed.ClientIdHeader, clientId);
        var response = await _client.SendAsync(request);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<GameDto>())!;
    }

    private Task<HttpResponseMessage> UpdateAsync(GameDto game, int[] rolls, DateTime? expected) =>
        _client.PutAsJsonAsync($"/api/games/{game.Id}", new SaveGameRequest(
            game.PlayedOn, game.Location, game.Notes, [new SaveGameEntryRequest(game.Entries[0].PlayerId, rolls)], expected));

    private async Task<EventReader> OpenEventsAsync()
    {
        var response = await _client.SendAsync(new HttpRequestMessage(HttpMethod.Get, "/api/events"), HttpCompletionOption.ResponseHeadersRead);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("text/event-stream", response.Content.Headers.ContentType?.MediaType);
        return new EventReader(response, new StreamReader(await response.Content.ReadAsStreamAsync()));
    }

    /// <summary>Liest einzelne Server-Sent Events; Pings werden übersprungen.</summary>
    private sealed class EventReader(HttpResponseMessage response, StreamReader reader) : IDisposable
    {
        public async Task<(string Event, string Data)> NextAsync()
        {
            using var cts = new CancellationTokenSource(Timeout);
            string? type = null;
            var data = "";
            while (await reader.ReadLineAsync(cts.Token) is { } line)
            {
                if (line.StartsWith("event: ", StringComparison.Ordinal)) type = line["event: ".Length..];
                else if (line.StartsWith("data: ", StringComparison.Ordinal)) data = line["data: ".Length..];
                else if (line.Length == 0 && type is not null)
                {
                    if (type != "ping") return (type, data);
                    type = null;
                    data = "";
                }
            }

            throw new InvalidOperationException("Der Ereignisstrom wurde beendet.");
        }

        public void Dispose()
        {
            reader.Dispose();
            response.Dispose();
        }
    }
}

public sealed class ChangeFeedTests
{
    [Fact]
    public async Task Subscriber_that_falls_behind_is_disconnected_instead_of_missing_changes()
    {
        var feed = new ChangeFeed();
        using var slow = feed.Subscribe();

        for (var i = 0; i <= ChangeFeed.SubscriberBuffer; i++) feed.Publish(new DataChangeDto("game", "updated", i, null, null));

        var received = 0;
        await foreach (var _ in slow.Reader.ReadAllAsync()) received++;
        Assert.Equal(ChangeFeed.SubscriberBuffer, received); // gepufferte Änderungen kommen noch an, dann endet der Strom
    }

    [Fact]
    public void Disposed_subscription_no_longer_receives_changes()
    {
        var feed = new ChangeFeed();
        var subscription = feed.Subscribe();
        Assert.Equal(1, feed.SubscriberCount);

        subscription.Dispose();
        feed.Publish(new DataChangeDto("game", "created", 1, null, null));

        Assert.Equal(0, feed.SubscriberCount);
        Assert.False(subscription.Reader.TryRead(out _));
    }

    [Fact]
    public async Task DisconnectAll_ends_every_stream_after_pending_changes()
    {
        var feed = new ChangeFeed();
        using var first = feed.Subscribe();
        using var second = feed.Subscribe();
        feed.Publish(new DataChangeDto("game", "updated", 1, null, null));

        feed.DisconnectAll();

        foreach (var subscription in new[] { first, second })
        {
            var received = 0;
            await foreach (var _ in subscription.Reader.ReadAllAsync()) received++;
            Assert.Equal(1, received);
        }
    }
}
