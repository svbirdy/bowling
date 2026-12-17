using Bowling.Server.Data;
using Bowling.Server.Domain;
using Bowling.Server.Live;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace Bowling.Server.Endpoints;

public static class GameEndpoints
{
    /// <summary>Spieltage je Seite der Spieleliste, wenn nichts angegeben ist.</summary>
    public const int DefaultPageDays = 10;

    public const int MaxPageDays = 100;

    /// <summary>
    /// Eine Seite der Spieleliste endet vor dem Spieltag, mit dem sie mehr Spiele als diese hätte (bei vielen Bahnen je Abend).
    /// Der erste Spieltag einer Seite zählt immer ganz, auch wenn er allein mehr Spiele hat.
    /// </summary>
    public const int MaxPageGames = 60;

    /// <summary>Obergrenze für laufende Spiele (schützt vor riesigen Antworten bei vielen nie beendeten Spielen).</summary>
    public const int MaxRunningGames = 50;

    public const int MaxLocationSuggestions = 20;

    public static RouteGroupBuilder MapGameEndpoints(this RouteGroupBuilder api)
    {
        var group = api.MapGroup("/games").WithTags("Spiele");

        // Spiele seitenweise nach Spieltagen, der neueste Tag zuerst. Eine Seite enthält immer ganze Spieltage;
        // die nächste Seite folgt mit before = NextBefore (null: keine älteren Spiele).
        group.MapGet("/", async Task<Results<Ok<GamePageDto>, ValidationProblem>> (
            int? playerId, DateOnly? before, int? days, BowlingDbContext db, CancellationToken ct) =>
        {
            var dayCount = days ?? DefaultPageDays;
            if (dayCount is < 1 or > MaxPageDays)
            {
                return TypedResults.ValidationProblem(new Dictionary<string, string[]>
                {
                    ["days"] = [$"Es können 1 bis {MaxPageDays} Spieltage auf einmal geladen werden."],
                });
            }

            IQueryable<Game> Filter(IQueryable<Game> games)
            {
                if (playerId is { } pid) games = games.Where(g => g.Entries.Any(e => e.PlayerId == pid));
                if (before is { } end) games = games.Where(g => g.PlayedOn < end);
                return games;
            }

            // Einen Spieltag mehr als angefordert abfragen, um zu wissen, ob es ältere gibt.
            var dates = await Filter(db.Games.AsNoTracking())
                .GroupBy(g => g.PlayedOn)
                .Select(g => new { Date = g.Key, Games = g.Count() })
                .OrderByDescending(d => d.Date)
                .Take(dayCount + 1)
                .ToListAsync(ct);
            if (dates.Count == 0) return TypedResults.Ok(new GamePageDto([], null));

            // An Tagen mit vielen Bahnen endet die Seite früher: höchstens so viele Spieltage, bis MaxPageGames erreicht ist
            // (mindestens einer, immer ganze Tage).
            var take = 0;
            for (var total = 0; take < Math.Min(dayCount, dates.Count) && (take == 0 || total + dates[take].Games <= MaxPageGames); take++)
            {
                total += dates[take].Games;
            }

            var hasMore = dates.Count > take;
            var oldest = dates[take - 1].Date;
            var games = await Filter(Query(db))
                .Where(g => g.PlayedOn >= oldest)
                .OrderByDescending(g => g.PlayedOn)
                .ThenByDescending(g => g.Id)
                .AsSplitQuery()
                .ToListAsync(ct);
            return TypedResults.Ok(new GamePageDto([.. games.Select(ToDto)], hasMore ? oldest : null));
        });

        // Monate, in denen gespielt wurde, der neueste zuerst (für den Sprung in der Spieleliste).
        group.MapGet("/months", async (int? playerId, BowlingDbContext db, CancellationToken ct) =>
        {
            var games = db.Games.AsNoTracking();
            if (playerId is { } pid) games = games.Where(g => g.Entries.Any(e => e.PlayerId == pid));

            // Je Spieltag zählen, dann im Speicher zu Monaten zusammenfassen: wenige Hundert Zeilen auch nach Jahren.
            var days = await games
                .GroupBy(g => g.PlayedOn)
                .Select(g => new { Date = g.Key, Games = g.Count() })
                .ToListAsync(ct);
            return days
                .GroupBy(d => (d.Date.Year, d.Date.Month))
                .OrderByDescending(m => m.Key)
                .Select(m => new GameMonthDto($"{m.Key.Year:D4}-{m.Key.Month:D2}", m.Count(), m.Sum(d => d.Games)))
                .ToList();
        });

        // Laufende Spiele (mindestens ein Spieler ist noch nicht fertig), unabhängig davon, welche Seite geladen ist.
        // Mit der Nummer am Spieltag, die sonst nur kennt, wer den ganzen Tag geladen hat.
        group.MapGet("/running", async (int? playerId, BowlingDbContext db, CancellationToken ct) =>
        {
            IQueryable<Game> Filter(IQueryable<Game> games) =>
                playerId is { } pid ? games.Where(g => g.Entries.Any(e => e.PlayerId == pid)) : games;

            var games = await Filter(Query(db))
                .Where(g => g.Entries.Any(e => !e.IsComplete))
                .OrderByDescending(g => g.PlayedOn)
                .ThenByDescending(g => g.Id)
                .Take(MaxRunningGames)
                .AsSplitQuery()
                .ToListAsync(ct);

            // Wie in der Spieleliste: Reihenfolge nach Id unter den (gefilterten) Spielen desselben Tages.
            var dates = games.Select(g => g.PlayedOn).Distinct().ToList();
            var sameDay = await Filter(db.Games.AsNoTracking())
                .Where(g => dates.Contains(g.PlayedOn))
                .Select(g => new { g.Id, g.PlayedOn })
                .ToListAsync(ct);
            var numbers = sameDay
                .GroupBy(g => g.PlayedOn)
                .SelectMany(day => day.OrderBy(g => g.Id).Select((g, i) => (g.Id, Number: i + 1)))
                .ToDictionary(g => g.Id, g => g.Number);

            return games.Select(g => new RunningGameDto(ToDto(g), numbers[g.Id])).ToList();
        });

        // Vorschläge für den Spiel-Editor: zuletzt verwendete Orte und die Aufstellung des letzten Spiels.
        group.MapGet("/suggestions", async (int? excludeGameId, BowlingDbContext db, CancellationToken ct) =>
        {
            var others = db.Games.AsNoTracking().Where(g => excludeGameId == null || g.Id != excludeGameId);

            var locations = await others
                .Where(g => g.Location != null && g.Location != "")
                .GroupBy(g => g.Location!)
                .Select(g => new { Location = g.Key, LastOn = g.Max(x => x.PlayedOn), LastId = g.Max(x => x.Id) })
                .OrderByDescending(x => x.LastOn)
                .ThenByDescending(x => x.LastId)
                .Take(MaxLocationSuggestions)
                .Select(x => x.Location)
                .ToListAsync(ct);

            var lastGameId = await others
                .OrderByDescending(g => g.PlayedOn)
                .ThenByDescending(g => g.Id)
                .Select(g => (int?)g.Id)
                .FirstOrDefaultAsync(ct);
            var lineup = lastGameId is { } id
                ? await db.GameEntries.AsNoTracking()
                    .Where(e => e.GameId == id)
                    .OrderBy(e => e.Position)
                    .Select(e => new TeamMemberDto(e.PlayerId, e.Player.Name))
                    .ToListAsync(ct)
                : [];

            return new GameSuggestionsDto(locations, lineup);
        });

        group.MapGet("/{id:int}", async Task<Results<Ok<GameDto>, NotFound>> (int id, BowlingDbContext db, CancellationToken ct) =>
            await Query(db).FirstOrDefaultAsync(g => g.Id == id, ct) is { } game
                ? TypedResults.Ok(ToDto(game))
                : TypedResults.NotFound());

        group.MapPost("/", async Task<Results<Created<GameDto>, ValidationProblem>> (
            SaveGameRequest request, BowlingDbContext db, ChangeFeed feed, HttpContext http, CancellationToken ct) =>
        {
            // Prüfen und Schreiben unter der Schreibsperre (siehe BowlingDbContext): Gleichzeitige Anfragen kommen nacheinander dran.
            await using var transaction = await db.Database.BeginTransactionAsync(ct);
            var game = new Game();
            if (await Apply(game, request, db, ct) is { } problem) return problem;

            db.Games.Add(game);
            await db.SaveChangesAsync(ct);
            await transaction.CommitAsync(ct);
            var saved = await Query(db).FirstAsync(g => g.Id == game.Id, ct);
            feed.Publish(http, "game", "created", saved.Id, saved.UpdatedAtUtc, affectsResults: ResultKey(saved).Length > 0);
            return TypedResults.Created($"/api/games/{game.Id}", ToDto(saved));
        });

        // Mit ExpectedUpdatedAtUtc: 409 samt aktuellem Spiel, wenn es inzwischen anderweitig geändert wurde.
        // Lesen, Prüfen und Schreiben laufen in einer Transaktion, die die Schreibsperre der Datenbank von Anfang an hält
        // (SQLite: BEGIN IMMEDIATE). Gleichzeitige Änderungen desselben Stands kommen so nacheinander an die Reihe, und
        // die zweite sieht den neuen Stand. Ohne das gewannen gelegentlich beide, und eine Änderung ging still verloren.
        // Das Concurrency-Token bleibt als zweite Sicherung.
        group.MapPut("/{id:int}", async Task<Results<Ok<GameDto>, NotFound, ValidationProblem, Conflict<GameDto>>> (
            int id, SaveGameRequest request, BowlingDbContext db, ChangeFeed feed, HttpContext http, CancellationToken ct) =>
        {
            await using var transaction = await db.Database.BeginTransactionAsync(ct);
            var game = await db.Games.Include(g => g.Entries).FirstOrDefaultAsync(g => g.Id == id, ct);
            if (game is null) return TypedResults.NotFound();

            if (request.ExpectedUpdatedAtUtc is { } expected && !SameInstant(expected, game.UpdatedAtUtc))
            {
                return TypedResults.Conflict(ToDto(await Query(db).FirstAsync(g => g.Id == id, ct)));
            }

            var resultsBefore = ResultKey(game);
            if (await Apply(game, request, db, ct) is { } problem) return problem;

            game.UpdatedAtUtc = NextStamp(game.UpdatedAtUtc);
            try
            {
                await db.SaveChangesAsync(ct);
                await transaction.CommitAsync(ct);
            }
            catch (DbUpdateConcurrencyException)
            {
                return await Query(db).FirstOrDefaultAsync(g => g.Id == id, ct) is { } current
                    ? TypedResults.Conflict(ToDto(current))
                    : TypedResults.NotFound();
            }

            var saved = await Query(db).FirstAsync(g => g.Id == id, ct);
            feed.Publish(http, "game", "updated", id, saved.UpdatedAtUtc, affectsResults: ResultKey(saved) != resultsBefore);
            return TypedResults.Ok(ToDto(saved));
        });

        group.MapDelete("/{id:int}", async Task<Results<NoContent, NotFound>> (
            int id, BowlingDbContext db, ChangeFeed feed, HttpContext http, CancellationToken ct) =>
        {
            var hadResults = await db.GameEntries.AnyAsync(e => e.GameId == id && e.IsComplete, ct);
            var deleted = await db.Games.Where(g => g.Id == id).ExecuteDeleteAsync(ct);
            if (deleted == 0) return TypedResults.NotFound();

            feed.Publish(http, "game", "deleted", id, affectsResults: hadResults);
            return TypedResults.NoContent();
        });

        return api;
    }

    /// <summary>
    /// Vergleicht zwei Zeitpunkte. Aus der Datenbank kommt <see cref="DateTimeKind.Unspecified"/> (gemeint ist UTC), vom
    /// Client je nach Schreibweise auch UTC oder Ortszeit.
    /// </summary>
    internal static bool SameInstant(DateTime a, DateTime b) => AsUtcTicks(a) == AsUtcTicks(b);

    private static long AsUtcTicks(DateTime value) => value.Kind == DateTimeKind.Local ? value.ToUniversalTime().Ticks : value.Ticks;

    /// <summary>Neuer Stand: jetzt, aber immer später als der bisherige, damit jede Änderung einen neuen Stand hat.</summary>
    private static DateTime NextStamp(DateTime previous)
    {
        var now = DateTime.UtcNow;
        return now.Ticks > previous.Ticks ? now : new DateTime(previous.Ticks + 1, DateTimeKind.Utc);
    }

    /// <summary>
    /// Was die Auswertungen von diesem Spiel sehen: Datum und die Würfe der abgeschlossenen Spielzettel. Leer, solange
    /// keiner abgeschlossen ist. Ändert sich der Schlüssel, ändern sich Statistiken, Historie und Rekorde.
    /// </summary>
    internal static string ResultKey(Game game)
    {
        var complete = game.Entries.Where(e => e.IsComplete).OrderBy(e => e.PlayerId).ToList();
        return complete.Count == 0
            ? string.Empty
            : $"{game.PlayedOn:O}|{string.Join(";", complete.Select(e => $"{e.PlayerId}:{string.Join(",", e.Rolls)}"))}";
    }

    private static IQueryable<Game> Query(BowlingDbContext db) =>
        db.Games.AsNoTracking().Include(g => g.Entries).ThenInclude(e => e.Player);

    private static GameDto ToDto(Game g) => new(
        g.Id,
        g.PlayedOn,
        g.Location,
        g.Notes,
        g.CreatedAtUtc,
        g.UpdatedAtUtc,
        g.Entries
            .OrderBy(e => e.Position)
            .Select(e => new GameEntryDto(e.PlayerId, e.Player.Name, e.Position, e.Rolls, e.Score, e.IsComplete, e.Strikes, e.Spares, e.FramesBehind))
            .ToList());

    /// <summary>Validiert die Anfrage und überträgt sie auf das Spiel. Liefert bei Fehlern ein ValidationProblem.</summary>
    private static async Task<ValidationProblem?> Apply(Game game, SaveGameRequest request, BowlingDbContext db, CancellationToken ct)
    {
        var errors = new Dictionary<string, string[]>();
        var entries = request.Entries ?? [];

        if (request.PlayedOn is null)
        {
            errors["playedOn"] = ["Bitte ein Datum angeben."];
        }

        if (request.Location?.Trim().Length > 200)
        {
            errors["location"] = ["Der Ort darf höchstens 200 Zeichen lang sein."];
        }

        if (request.Notes?.Length > 2000)
        {
            errors["notes"] = ["Die Notizen dürfen höchstens 2000 Zeichen lang sein."];
        }

        if (entries.Count == 0)
        {
            errors["entries"] = ["Mindestens ein Spieler muss teilnehmen."];
        }
        else if (entries.Select(e => e.PlayerId).Distinct().Count() != entries.Count)
        {
            errors["entries"] = ["Jeder Spieler darf nur einmal pro Spiel teilnehmen."];
        }

        var playerIds = entries.Select(e => e.PlayerId).Distinct().ToList();
        var existing = await db.Players.Where(p => playerIds.Contains(p.Id)).Select(p => p.Id).ToListAsync(ct);
        var missing = playerIds.Except(existing).ToList();
        if (missing.Count > 0)
        {
            errors["entries"] = [$"Unbekannte Spieler-ID(s): {string.Join(", ", missing)}."];
        }

        var scores = new List<ScoreResult>(entries.Count);
        for (var i = 0; i < entries.Count; i++)
        {
            if (entries[i].FramesBehind is < 0 or > 9)
            {
                errors[$"entries[{i}].framesBehind"] = ["Ein Spieler kann höchstens 9 Frames zurückliegen."];
            }

            try
            {
                scores.Add(BowlingScorer.Score(entries[i].Rolls ?? []));
            }
            catch (InvalidRollsException ex)
            {
                errors[$"entries[{i}].rolls"] = [ex.Message];
            }
        }

        if (errors.Count > 0)
        {
            return TypedResults.ValidationProblem(errors);
        }

        game.PlayedOn = request.PlayedOn!.Value;
        game.Location = string.IsNullOrWhiteSpace(request.Location) ? null : request.Location.Trim();
        game.Notes = string.IsNullOrWhiteSpace(request.Notes) ? null : request.Notes.Trim();

        // Teilnehmer abgleichen: entfernte löschen, bestehende aktualisieren, neue hinzufügen.
        game.Entries.RemoveAll(e => !playerIds.Contains(e.PlayerId));
        for (var i = 0; i < entries.Count; i++)
        {
            var item = entries[i];
            var score = scores[i];
            var entry = game.Entries.FirstOrDefault(e => e.PlayerId == item.PlayerId);
            if (entry is null)
            {
                entry = new GameEntry { PlayerId = item.PlayerId };
                game.Entries.Add(entry);
            }

            entry.Position = i;
            entry.Rolls = [.. item.Rolls ?? []];
            entry.FramesBehind = item.FramesBehind ?? entry.FramesBehind;
            entry.Score = score.Total;
            entry.IsComplete = score.IsComplete;
            entry.Strikes = score.Strikes;
            entry.Spares = score.Spares;
        }

        return null;
    }
}
