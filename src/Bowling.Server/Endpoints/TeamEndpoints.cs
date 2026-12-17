using Bowling.Server.Data;
using Bowling.Server.Live;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace Bowling.Server.Endpoints;

public static class TeamEndpoints
{
    public static RouteGroupBuilder MapTeamEndpoints(this RouteGroupBuilder api)
    {
        var group = api.MapGroup("/teams").WithTags("Teams");

        group.MapGet("/", async (BowlingDbContext db, CancellationToken ct) =>
        {
            var teams = await db.Teams.AsNoTracking()
                .Include(t => t.Players)
                .OrderBy(t => t.Name)
                .ToListAsync(ct);
            return teams.Select(ToDto).ToList();
        });

        group.MapGet("/{id:int}", async Task<Results<Ok<TeamDto>, NotFound>> (int id, BowlingDbContext db, CancellationToken ct) =>
            await LoadAsync(db, id, ct) is { } team ? TypedResults.Ok(ToDto(team)) : TypedResults.NotFound());

        group.MapPost("/", async Task<Results<Created<TeamDto>, ValidationProblem, Conflict<string>>> (
            SaveTeamRequest request, BowlingDbContext db, ChangeFeed feed, HttpContext http, CancellationToken ct) =>
        {
            var name = request.Name?.Trim();
            if (PlayerEndpoints.Validate(name) is { } problem) return problem;

            // Prüfen und Schreiben unter der Schreibsperre (siehe BowlingDbContext): Gleichzeitige Anfragen kommen nacheinander dran.
            await using var transaction = await db.Database.BeginTransactionAsync(ct);
            if (await db.Teams.AnyAsync(t => t.Name == name, ct))
            {
                return TypedResults.Conflict($"Ein Team namens „{name}“ existiert bereits.");
            }

            var team = new Team { Name = name! };
            db.Teams.Add(team);
            await db.SaveChangesAsync(ct);
            await transaction.CommitAsync(ct);
            feed.Publish(http, "team", "created", team.Id, affectsResults: false);
            return TypedResults.Created($"/api/teams/{team.Id}", ToDto(team));
        });

        group.MapPut("/{id:int}", async Task<Results<Ok<TeamDto>, NotFound, ValidationProblem, Conflict<string>>> (
            int id, SaveTeamRequest request, BowlingDbContext db, ChangeFeed feed, HttpContext http, CancellationToken ct) =>
        {
            var name = request.Name?.Trim();
            if (PlayerEndpoints.Validate(name) is { } problem) return problem;

            // Prüfen und Schreiben unter der Schreibsperre (siehe BowlingDbContext): Gleichzeitige Anfragen kommen nacheinander dran.
            await using var transaction = await db.Database.BeginTransactionAsync(ct);
            var team = await LoadAsync(db, id, ct);
            if (team is null) return TypedResults.NotFound();

            if (await db.Teams.AnyAsync(t => t.Id != id && t.Name == name, ct))
            {
                return TypedResults.Conflict($"Ein Team namens „{name}“ existiert bereits.");
            }

            team.Name = name!;
            await db.SaveChangesAsync(ct);
            await transaction.CommitAsync(ct);
            feed.Publish(http, "team", "updated", id);
            return TypedResults.Ok(ToDto(team));
        });

        // Löschen eines Teams entfernt nur die Zuordnung; die Spieler bleiben erhalten (ON DELETE SET NULL).
        group.MapDelete("/{id:int}", async Task<Results<NoContent, NotFound>> (
            int id, BowlingDbContext db, ChangeFeed feed, HttpContext http, CancellationToken ct) =>
        {
            var team = await LoadAsync(db, id, ct);
            if (team is null) return TypedResults.NotFound();

            db.Teams.Remove(team);
            await db.SaveChangesAsync(ct);
            feed.Publish(http, "team", "deleted", id);
            return TypedResults.NoContent();
        });

        return api;
    }

    private static Task<Team?> LoadAsync(BowlingDbContext db, int id, CancellationToken ct) =>
        db.Teams.Include(t => t.Players).SingleOrDefaultAsync(t => t.Id == id, ct);

    private static TeamDto ToDto(Team team) => new(
        team.Id,
        team.Name,
        team.CreatedAtUtc,
        team.Players.OrderBy(p => p.Name).Select(p => new TeamMemberDto(p.Id, p.Name)).ToList());
}
