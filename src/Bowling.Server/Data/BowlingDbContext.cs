using Microsoft.EntityFrameworkCore;

namespace Bowling.Server.Data;

public sealed class Player
{
    public int Id { get; set; }
    public required string Name { get; set; }
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
    public int? TeamId { get; set; }
    public Team? Team { get; set; }
    public List<GameEntry> Entries { get; set; } = [];
}

/// <summary>Ein Team, dem Spieler zugeordnet werden können (jeder Spieler gehört höchstens einem Team an).</summary>
public sealed class Team
{
    public int Id { get; set; }
    public required string Name { get; set; }
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
    public List<Player> Players { get; set; } = [];
}

/// <summary>Ein Bowling-Spiel (z. B. ein Abend auf der Bahn) mit einem oder mehreren Spielern.</summary>
public sealed class Game
{
    public int Id { get; set; }
    public DateOnly PlayedOn { get; set; }
    public string? Location { get; set; }
    public string? Notes { get; set; }
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAtUtc { get; set; } = DateTime.UtcNow;
    public List<GameEntry> Entries { get; set; } = [];
}

/// <summary>Der Spielzettel eines Spielers innerhalb eines Spiels.</summary>
public sealed class GameEntry
{
    public int Id { get; set; }
    public int GameId { get; set; }
    public Game Game { get; set; } = null!;
    public int PlayerId { get; set; }
    public Player Player { get; set; } = null!;
    public int Position { get; set; }
    public List<int> Rolls { get; set; } = [];

    // Denormalisiert für Statistiken; wird beim Speichern aus den Würfen berechnet.
    public int Score { get; set; }
    public bool IsComplete { get; set; }
    public int Strikes { get; set; }
    public int Spares { get; set; }
}

public sealed class BowlingDbContext(DbContextOptions<BowlingDbContext> options) : DbContext(options)
{
    public DbSet<Player> Players => Set<Player>();
    public DbSet<Team> Teams => Set<Team>();
    public DbSet<Game> Games => Set<Game>();
    public DbSet<GameEntry> GameEntries => Set<GameEntry>();

    protected override void ConfigureConventions(ModelConfigurationBuilder configurationBuilder) =>
        // SQLite speichert keine DateTimeKind-Information: alle Zeitstempel sind UTC.
        configurationBuilder.Properties<DateTime>().HaveConversion<UtcDateTimeConverter>();

    private sealed class UtcDateTimeConverter() : Microsoft.EntityFrameworkCore.Storage.ValueConversion.ValueConverter<DateTime, DateTime>(
        v => v.ToUniversalTime(),
        v => DateTime.SpecifyKind(v, DateTimeKind.Utc));

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<Player>(e =>
        {
            e.Property(p => p.Name).HasMaxLength(100);
            e.HasIndex(p => p.Name).IsUnique();
            e.HasOne(p => p.Team).WithMany(t => t.Players).HasForeignKey(p => p.TeamId).OnDelete(DeleteBehavior.SetNull);
        });

        modelBuilder.Entity<Team>(e =>
        {
            e.Property(t => t.Name).HasMaxLength(100);
            e.HasIndex(t => t.Name).IsUnique();
        });

        modelBuilder.Entity<Game>(e =>
        {
            e.Property(g => g.Location).HasMaxLength(200);
            e.Property(g => g.Notes).HasMaxLength(2000);
            e.HasIndex(g => g.PlayedOn);
            // Jede Änderung setzt UpdatedAtUtc neu; gleichzeitige Änderungen desselben Spiels fallen so auf.
            e.Property(g => g.UpdatedAtUtc).IsConcurrencyToken();
            e.HasMany(g => g.Entries).WithOne(x => x.Game).HasForeignKey(x => x.GameId).OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<GameEntry>(e =>
        {
            e.HasOne(x => x.Player).WithMany(p => p.Entries).HasForeignKey(x => x.PlayerId).OnDelete(DeleteBehavior.Restrict);
            e.HasIndex(x => new { x.GameId, x.PlayerId }).IsUnique();
            // Spiele eines Spielers ohne Zugriff auf die Zeilen (mit den Würfen): Über 20 Jahre braucht die Spielerliste
            // (Zahl der Spiele, zuletzt gespielt) sonst über eine halbe Sekunde. Ersetzt den Index auf PlayerId allein.
            e.HasIndex(x => new { x.PlayerId, x.GameId }).HasDatabaseName(PlayerGamesIndex);
        });
    }

    /// <summary>Name des Index (PlayerId, GameId); in EnsureSchemaAsync ebenso geschrieben.</summary>
    public const string PlayerGamesIndex = "IX_GameEntries_PlayerId_GameId";

    /// <summary>
    /// Legt die Datenbank an bzw. ergänzt in bestehenden Datenbanken (per <c>EnsureCreated</c> angelegt,
    /// ohne Migrationen) die seither hinzugekommenen Tabellen, Spalten und Indizes.
    /// </summary>
    public async Task EnsureSchemaAsync(CancellationToken ct = default)
    {
        if (await Database.EnsureCreatedAsync(ct)) return;

        var hasTeamId = await Database
            .SqlQueryRaw<int>("SELECT COUNT(*) AS \"Value\" FROM pragma_table_info('Players') WHERE name = 'TeamId'")
            .SingleAsync(ct) > 0;
        if (!hasTeamId) await AddTeamsAsync(ct);

        // Seit Dezember 2026: Index (PlayerId, GameId) statt PlayerId allein. Beim ersten Start einmal angelegt.
        await Database.ExecuteSqlRawAsync("""
            CREATE INDEX IF NOT EXISTS "IX_GameEntries_PlayerId_GameId" ON "GameEntries" ("PlayerId", "GameId");
            DROP INDEX IF EXISTS "IX_GameEntries_PlayerId";
            """, ct);
    }

    private async Task AddTeamsAsync(CancellationToken ct)
    {
        await using var transaction = await Database.BeginTransactionAsync(ct);
        await Database.ExecuteSqlRawAsync("""
            CREATE TABLE IF NOT EXISTS "Teams" (
                "Id" INTEGER NOT NULL CONSTRAINT "PK_Teams" PRIMARY KEY AUTOINCREMENT,
                "Name" TEXT NOT NULL,
                "CreatedAtUtc" TEXT NOT NULL
            );
            CREATE UNIQUE INDEX IF NOT EXISTS "IX_Teams_Name" ON "Teams" ("Name");
            ALTER TABLE "Players" ADD COLUMN "TeamId" INTEGER NULL CONSTRAINT "FK_Players_Teams_TeamId" REFERENCES "Teams" ("Id") ON DELETE SET NULL;
            CREATE INDEX IF NOT EXISTS "IX_Players_TeamId" ON "Players" ("TeamId");
            """, ct);
        await transaction.CommitAsync(ct);
    }

    /// <summary>
    /// Baut den SQLite-Connection-String. Relative Pfade werden relativ zum Content-Root aufgelöst,
    /// der Zielordner wird bei Bedarf angelegt.
    /// </summary>
    public static string BuildConnectionString(IConfiguration configuration, IHostEnvironment environment)
    {
        var path = configuration["Database:Path"] ?? Path.Combine("App_Data", "bowling.db");
        if (!Path.IsPathRooted(path))
        {
            path = Path.Combine(environment.ContentRootPath, path);
        }

        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        return $"Data Source={path}";
    }
}
