using Bowling.Server.Data;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace Bowling.Server.Endpoints;

public static class PlayerEndpoints
{
    public static RouteGroupBuilder MapPlayerEndpoints(this RouteGroupBuilder api)
    {
        var group = api.MapGroup("/players").WithTags("Spieler");

        group.MapGet("/", async (BowlingDbContext db, CancellationToken ct) =>
            await db.Players
                .OrderBy(p => p.Name)
                .Select(p => new PlayerDto(p.Id, p.Name, p.CreatedAtUtc, p.Entries.Count))
                .ToListAsync(ct));

        group.MapPost("/", async Task<Results<Created<PlayerDto>, ValidationProblem, Conflict<string>>> (
            SavePlayerRequest request, BowlingDbContext db, CancellationToken ct) =>
        {
            var name = request.Name?.Trim();
            if (Validate(name) is { } problem) return problem;

            if (await db.Players.AnyAsync(p => p.Name == name, ct))
            {
                return TypedResults.Conflict($"Ein Spieler namens „{name}“ existiert bereits.");
            }

            var player = new Player { Name = name! };
            db.Players.Add(player);
            await db.SaveChangesAsync(ct);
            return TypedResults.Created($"/api/players/{player.Id}", new PlayerDto(player.Id, player.Name, player.CreatedAtUtc, 0));
        });

        group.MapPut("/{id:int}", async Task<Results<Ok<PlayerDto>, NotFound, ValidationProblem, Conflict<string>>> (
            int id, SavePlayerRequest request, BowlingDbContext db, CancellationToken ct) =>
        {
            var name = request.Name?.Trim();
            if (Validate(name) is { } problem) return problem;

            var player = await db.Players.FindAsync([id], ct);
            if (player is null) return TypedResults.NotFound();

            if (await db.Players.AnyAsync(p => p.Id != id && p.Name == name, ct))
            {
                return TypedResults.Conflict($"Ein Spieler namens „{name}“ existiert bereits.");
            }

            player.Name = name!;
            await db.SaveChangesAsync(ct);
            var games = await db.GameEntries.CountAsync(e => e.PlayerId == id, ct);
            return TypedResults.Ok(new PlayerDto(player.Id, player.Name, player.CreatedAtUtc, games));
        });

        group.MapDelete("/{id:int}", async Task<Results<NoContent, NotFound, Conflict<string>>> (
            int id, BowlingDbContext db, CancellationToken ct) =>
        {
            var player = await db.Players.FindAsync([id], ct);
            if (player is null) return TypedResults.NotFound();

            if (await db.GameEntries.AnyAsync(e => e.PlayerId == id, ct))
            {
                return TypedResults.Conflict("Der Spieler hat bereits Spiele und kann nicht gelöscht werden.");
            }

            db.Players.Remove(player);
            await db.SaveChangesAsync(ct);
            return TypedResults.NoContent();
        });

        return api;
    }

    private static ValidationProblem? Validate(string? name)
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
