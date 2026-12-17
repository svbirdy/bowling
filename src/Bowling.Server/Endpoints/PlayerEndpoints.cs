using Bowling.Server.Data;
using Bowling.Server.Live;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace Bowling.Server.Endpoints;

public static class PlayerEndpoints
{
    public static RouteGroupBuilder MapPlayerEndpoints(this RouteGroupBuilder api)
    {
        var group = api.MapGroup("/players").WithTags("Spieler");

        group.MapGet("/", async (int? teamId, BowlingDbContext db, CancellationToken ct) =>
            await db.Players
                .Where(p => teamId == null || p.TeamId == teamId)
                .OrderBy(p => p.Name)
                .Select(p => new PlayerDto(p.Id, p.Name, p.TeamId, p.Team != null ? p.Team.Name : null, p.CreatedAtUtc, p.Entries.Count,
                    p.Entries.Max(e => (DateOnly?)e.Game.PlayedOn)))
                .ToListAsync(ct));

        group.MapPost("/", async Task<Results<Created<PlayerDto>, ValidationProblem, Conflict<string>>> (
            SavePlayerRequest request, BowlingDbContext db, ChangeFeed feed, HttpContext http, CancellationToken ct) =>
        {
            var name = request.Name?.Trim();
            if (Validate(name) is { } problem) return problem;

            // Prüfen und Schreiben unter der Schreibsperre (siehe BowlingDbContext): Gleichzeitige Anfragen kommen nacheinander dran.
            await using var transaction = await db.Database.BeginTransactionAsync(ct);
            var team = await FindTeamAsync(db, request.TeamId, ct);
            if (request.TeamId is not null && team is null) return UnknownTeam();

            if (await db.Players.AnyAsync(p => p.Name == name, ct))
            {
                return TypedResults.Conflict($"Ein Spieler namens „{name}“ existiert bereits.");
            }

            var player = new Player { Name = name!, Team = team };
            db.Players.Add(player);
            await db.SaveChangesAsync(ct);
            await transaction.CommitAsync(ct);
            feed.Publish(http, "player", "created", player.Id, affectsResults: false);
            return TypedResults.Created($"/api/players/{player.Id}",
                new PlayerDto(player.Id, player.Name, team?.Id, team?.Name, player.CreatedAtUtc, 0, null));
        });

        group.MapPut("/{id:int}", async Task<Results<Ok<PlayerDto>, NotFound, ValidationProblem, Conflict<string>>> (
            int id, SavePlayerRequest request, BowlingDbContext db, ChangeFeed feed, HttpContext http, CancellationToken ct) =>
        {
            var name = request.Name?.Trim();
            if (Validate(name) is { } problem) return problem;

            // Prüfen und Schreiben unter der Schreibsperre (siehe BowlingDbContext): Gleichzeitige Anfragen kommen nacheinander dran.
            await using var transaction = await db.Database.BeginTransactionAsync(ct);
            var player = await db.Players.FindAsync([id], ct);
            if (player is null) return TypedResults.NotFound();

            var team = await FindTeamAsync(db, request.TeamId, ct);
            if (request.TeamId is not null && team is null) return UnknownTeam();

            if (await db.Players.AnyAsync(p => p.Id != id && p.Name == name, ct))
            {
                return TypedResults.Conflict($"Ein Spieler namens „{name}“ existiert bereits.");
            }

            player.Name = name!;
            player.TeamId = team?.Id;
            await db.SaveChangesAsync(ct);
            await transaction.CommitAsync(ct);
            feed.Publish(http, "player", "updated", id);
            var games = await db.GameEntries.CountAsync(e => e.PlayerId == id, ct);
            var lastPlayedOn = await db.GameEntries.Where(e => e.PlayerId == id).MaxAsync(e => (DateOnly?)e.Game.PlayedOn, ct);
            return TypedResults.Ok(new PlayerDto(player.Id, player.Name, team?.Id, team?.Name, player.CreatedAtUtc, games, lastPlayedOn));
        });

        group.MapDelete("/{id:int}", async Task<Results<NoContent, NotFound, Conflict<string>>> (
            int id, BowlingDbContext db, ChangeFeed feed, HttpContext http, CancellationToken ct) =>
        {
            // Prüfen und Schreiben unter der Schreibsperre (siehe BowlingDbContext): Gleichzeitige Anfragen kommen nacheinander dran.
            await using var transaction = await db.Database.BeginTransactionAsync(ct);
            var player = await db.Players.FindAsync([id], ct);
            if (player is null) return TypedResults.NotFound();

            if (await db.GameEntries.AnyAsync(e => e.PlayerId == id, ct))
            {
                return TypedResults.Conflict("Der Spieler hat bereits Spiele und kann nicht gelöscht werden.");
            }

            db.Players.Remove(player);
            await db.SaveChangesAsync(ct);
            await transaction.CommitAsync(ct);
            feed.Publish(http, "player", "deleted", id);
            return TypedResults.NoContent();
        });

        return api;
    }

    private static async Task<Team?> FindTeamAsync(BowlingDbContext db, int? teamId, CancellationToken ct) =>
        teamId is { } id ? await db.Teams.FindAsync([id], ct) : null;

    private static ValidationProblem UnknownTeam() =>
        TypedResults.ValidationProblem(new Dictionary<string, string[]> { ["teamId"] = ["Das ausgewählte Team existiert nicht."] });

    internal static ValidationProblem? Validate(string? name)
    {
        if (string.IsNullOrWhiteSpace(name))
        {
            return TypedResults.ValidationProblem(new Dictionary<string, string[]> { ["name"] = ["Bitte einen Namen angeben."] });
        }

        if (name.Length > 100)
        {
            return TypedResults.ValidationProblem(new Dictionary<string, string[]> { ["name"] = ["Der Name darf höchstens 100 Zeichen lang sein."] });
        }

        return null;
    }
}
