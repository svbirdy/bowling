using System.Net;
using System.Net.Http.Json;
using Bowling.Server.Data;
using Bowling.Server.Endpoints;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace Bowling.Server.Tests;

/// <summary>Startet den Server gegen eine eigene, temporäre SQLite-Datenbank.</summary>
public sealed class BowlingAppFactory : WebApplicationFactory<Program>
{
    public string DatabasePath { get; } = Path.Combine(Path.GetTempPath(), $"bowling-test-{Guid.NewGuid():N}.db");

    protected override void ConfigureWebHost(Microsoft.AspNetCore.Hosting.IWebHostBuilder builder) =>
        builder.UseSetting(RecordBookCache.WarmUpKey, "false").ConfigureTestServices(services =>
        {
            services.RemoveAll<IDbContextOptionsConfiguration<BowlingDbContext>>();
            services.RemoveAll<DbContextOptions<BowlingDbContext>>();
            services.AddDbContext<BowlingDbContext>(o => o.UseSqlite($"Data Source={DatabasePath};Pooling=False"));
        });

    public override async ValueTask DisposeAsync()
    {
        await base.DisposeAsync();
        File.Delete(DatabasePath);
    }
}

public sealed class TeamApiTests : IAsyncLifetime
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
    public async Task Player_can_be_assigned_to_team_moved_and_removed()
    {
        var red = await CreateTeamAsync("Rot");
        var blue = await CreateTeamAsync("Blau");

        var created = await _client.PostAsJsonAsync("/api/players", new SavePlayerRequest("Anna", red.Id));
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var anna = (await created.Content.ReadFromJsonAsync<PlayerDto>())!;
        Assert.Equal(red.Id, anna.TeamId);
        Assert.Equal("Rot", anna.TeamName);

        var moved = await PutPlayerAsync(anna.Id, new SavePlayerRequest("Anna", blue.Id));
        Assert.Equal(blue.Id, moved.TeamId);
        Assert.Equal("Blau", moved.TeamName);

        var teams = await _client.GetFromJsonAsync<List<TeamDto>>("/api/teams");
        Assert.Empty(teams!.Single(t => t.Id == red.Id).Players);
        Assert.Equal("Anna", Assert.Single(teams!.Single(t => t.Id == blue.Id).Players).Name);

        var players = await _client.GetFromJsonAsync<List<PlayerDto>>($"/api/players?teamId={blue.Id}");
        Assert.Equal(anna.Id, Assert.Single(players!).Id);

        var unassigned = await PutPlayerAsync(anna.Id, new SavePlayerRequest("Anna", null));
        Assert.Null(unassigned.TeamId);
        Assert.Null(unassigned.TeamName);
    }

    [Fact]
    public async Task Deleting_team_keeps_its_players_without_team()
    {
        var team = await CreateTeamAsync("Löschteam");
        var player = (await (await _client.PostAsJsonAsync("/api/players", new SavePlayerRequest("Bernd", team.Id)))
            .Content.ReadFromJsonAsync<PlayerDto>())!;

        Assert.Equal(HttpStatusCode.NoContent, (await _client.DeleteAsync($"/api/teams/{team.Id}")).StatusCode);

        var players = await _client.GetFromJsonAsync<List<PlayerDto>>("/api/players");
        var bernd = players!.Single(p => p.Id == player.Id);
        Assert.Null(bernd.TeamId);
        Assert.Equal(HttpStatusCode.NotFound, (await _client.GetAsync($"/api/teams/{team.Id}")).StatusCode);
    }

    [Fact]
    public async Task Unknown_team_is_rejected()
    {
        var response = await _client.PostAsJsonAsync("/api/players", new SavePlayerRequest("Carla", 9999));
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Team_names_are_unique_and_required()
    {
        await CreateTeamAsync("Doppelt");
        Assert.Equal(HttpStatusCode.Conflict, (await _client.PostAsJsonAsync("/api/teams", new SaveTeamRequest(" Doppelt "))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await _client.PostAsJsonAsync("/api/teams", new SaveTeamRequest("  "))).StatusCode);
    }

    private async Task<TeamDto> CreateTeamAsync(string name)
    {
        var response = await _client.PostAsJsonAsync("/api/teams", new SaveTeamRequest(name));
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<TeamDto>())!;
    }

    private async Task<PlayerDto> PutPlayerAsync(int id, SavePlayerRequest request)
    {
        var response = await _client.PutAsJsonAsync($"/api/players/{id}", request);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<PlayerDto>())!;
    }
}

public sealed class SchemaUpgradeTests
{
    [Fact]
    public async Task Database_without_teams_is_upgraded_and_keeps_its_data()
    {
        var path = Path.Combine(Path.GetTempPath(), $"bowling-upgrade-{Guid.NewGuid():N}.db");
        var connectionString = $"Data Source={path};Pooling=False";
        try
        {
            // Schema, wie es vor Einführung der Teams per EnsureCreated angelegt wurde.
            await using (var connection = new SqliteConnection(connectionString))
            {
                await connection.OpenAsync();
                await using var command = connection.CreateCommand();
                command.CommandText = """
                    CREATE TABLE "Games" ("Id" INTEGER NOT NULL CONSTRAINT "PK_Games" PRIMARY KEY AUTOINCREMENT, "PlayedOn" TEXT NOT NULL, "Location" TEXT NULL, "Notes" TEXT NULL, "CreatedAtUtc" TEXT NOT NULL, "UpdatedAtUtc" TEXT NOT NULL);
                    CREATE TABLE "Players" ("Id" INTEGER NOT NULL CONSTRAINT "PK_Players" PRIMARY KEY AUTOINCREMENT, "Name" TEXT NOT NULL, "CreatedAtUtc" TEXT NOT NULL);
                    CREATE TABLE "GameEntries" ("Id" INTEGER NOT NULL CONSTRAINT "PK_GameEntries" PRIMARY KEY AUTOINCREMENT, "GameId" INTEGER NOT NULL, "PlayerId" INTEGER NOT NULL, "Position" INTEGER NOT NULL, "Rolls" TEXT NOT NULL, "Score" INTEGER NOT NULL, "IsComplete" INTEGER NOT NULL, "Strikes" INTEGER NOT NULL, "Spares" INTEGER NOT NULL,
                        CONSTRAINT "FK_GameEntries_Games_GameId" FOREIGN KEY ("GameId") REFERENCES "Games" ("Id") ON DELETE CASCADE,
                        CONSTRAINT "FK_GameEntries_Players_PlayerId" FOREIGN KEY ("PlayerId") REFERENCES "Players" ("Id") ON DELETE RESTRICT);
                    CREATE UNIQUE INDEX "IX_Players_Name" ON "Players" ("Name");
                    CREATE INDEX "IX_GameEntries_PlayerId" ON "GameEntries" ("PlayerId");
                    INSERT INTO "Players" ("Name", "CreatedAtUtc") VALUES ('Alt', '2026-01-01 00:00:00');
                    """;
                await command.ExecuteNonQueryAsync();
            }

            var options = new DbContextOptionsBuilder<BowlingDbContext>().UseSqlite(connectionString).Options;
            await using (var db = new BowlingDbContext(options))
            {
                await db.EnsureSchemaAsync();
                await db.EnsureSchemaAsync(); // zweiter Aufruf ist ein No-op

                // Der Index (PlayerId, GameId) ersetzt den auf PlayerId allein.
                Assert.Equal(["IX_GameEntries_PlayerId_GameId"], await GameEntryIndexesAsync(db, "IX_GameEntries_PlayerId%"));
                // Danach geht es per Migrationen weiter: Die erste ist als angewendet eingetragen.
                Assert.Empty(await db.Database.GetPendingMigrationsAsync());

                var team = new Team { Name = "Neu" };
                db.Teams.Add(team);
                var player = await db.Players.SingleAsync(p => p.Name == "Alt");
                Assert.Null(player.TeamId);
                player.Team = team;
                await db.SaveChangesAsync();
            }

            await using (var db = new BowlingDbContext(options))
            {
                var player = await db.Players.Include(p => p.Team).SingleAsync();
                Assert.Equal("Neu", player.Team?.Name);

                // ON DELETE SET NULL greift auch direkt in der Datenbank.
                await db.Teams.ExecuteDeleteAsync();
                Assert.Null(await db.Players.Select(p => p.TeamId).SingleAsync());
            }
        }
        finally
        {
            File.Delete(path);
        }
    }

    [Fact]
    public async Task New_database_has_the_player_games_index()
    {
        var path = Path.Combine(Path.GetTempPath(), $"bowling-new-{Guid.NewGuid():N}.db");
        var options = new DbContextOptionsBuilder<BowlingDbContext>().UseSqlite($"Data Source={path};Pooling=False").Options;
        try
        {
            await using var db = new BowlingDbContext(options);
            await db.EnsureSchemaAsync();
            Assert.Equal([BowlingDbContext.PlayerGamesIndex], await GameEntryIndexesAsync(db, "IX_GameEntries_PlayerId%"));
        }
        finally
        {
            File.Delete(path);
        }
    }

    private static Task<List<string>> GameEntryIndexesAsync(BowlingDbContext db, string pattern) =>
        db.Database
            .SqlQueryRaw<string>("SELECT name AS \"Value\" FROM sqlite_master WHERE type = 'index' AND tbl_name = 'GameEntries' AND name LIKE {0} ORDER BY name", pattern)
            .ToListAsync();
}
