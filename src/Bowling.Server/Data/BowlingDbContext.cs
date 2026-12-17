using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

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

    /// <summary>
    /// Mitten im Spiel dazugekommen und reihum mitgespielt: um so viele Frames liegt der Spieler hinter den anderen
    /// (seine fehlenden Frames wirft er am Ende). 0: von Anfang an dabei oder fehlende Frames sofort nachgeholt. Wirkt
    /// nur darauf, wer am Zug ist, nicht auf die Wertung.
    /// </summary>
    public int FramesBehind { get; set; }

    // Denormalisiert für Statistiken; wird beim Speichern aus den Würfen berechnet.
    public int Score { get; set; }
    public bool IsComplete { get; set; }
    public int Strikes { get; set; }
    public int Spares { get; set; }
}

public sealed class BowlingDbContext : DbContext
{
    /// <summary>
    /// Jedes Speichern läuft in einer eigenen Transaktion, auch wenn es nur ein Befehl ist (EF ließe sie dann weg). Bei
    /// SQLite heißt das BEGIN IMMEDIATE: Die Schreibsperre wird vorab geholt, gewartet wird höchstens beim COMMIT. Ohne
    /// Transaktion wird ein einzelner Befehl erst an seinem Ende gespeichert. Trifft er dort auf eine Lesesperre
    /// (SQLITE_BUSY), setzt Microsoft.Data.Sqlite ihn zurück und führt ihn neu aus. Ein UPDATE mit Concurrency-Token traf
    /// dann keine Zeile mehr, falls inzwischen ein anderes Gerät gespeichert hatte. EF hatte das „1“ aus dem ersten
    /// Versuch aber schon gezählt: Erfolg gemeldet, Änderung verloren.
    /// </summary>
    public BowlingDbContext(DbContextOptions<BowlingDbContext> options)
        : base(options) => Database.AutoTransactionBehavior = AutoTransactionBehavior.Always;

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
            // Nachträglich angehängt (ALTER TABLE braucht für NOT NULL einen Standardwert); im Modell ebenso, damit es dem
            // Schema aus den Migrationen entspricht.
            e.Property(x => x.FramesBehind).HasDefaultValue(0);
            // Spiele eines Spielers ohne Zugriff auf die Zeilen (mit den Würfen): Über 20 Jahre braucht die Spielerliste
            // (Zahl der Spiele, zuletzt gespielt) sonst über eine halbe Sekunde. Ersetzt den Index auf PlayerId allein.
            e.HasIndex(x => new { x.PlayerId, x.GameId }).HasDatabaseName(PlayerGamesIndex);
        });
    }

    /// <summary>Name des Index (PlayerId, GameId); in <c>AdoptLegacyDatabaseAsync</c> ebenso geschrieben.</summary>
    public const string PlayerGamesIndex = "IX_GameEntries_PlayerId_GameId";

    /// <summary>
    /// Bringt die Datenbank per Migrationen (<c>Data/Migrations</c>) auf den Stand des Modells. Datenbanken aus der Zeit
    /// vor den Migrationen (per <c>EnsureCreated</c> angelegt) werden vorher einmal übernommen.
    /// </summary>
    public async Task EnsureSchemaAsync(CancellationToken ct = default)
    {
        await AdoptLegacyDatabaseAsync(ct);

        // Schneller Weg beim gewöhnlichen Start: Nur die Historie lesen. MigrateAsync vergliche zusätzlich das Modell
        // mit dem Snapshot (das prüft SchemaMigrationTests) und nähme eine Sperre, auch wenn nichts zu tun ist.
        if ((await Database.GetPendingMigrationsAsync(ct)).Any())
        {
            await Database.MigrateAsync(ct);
        }
    }

    /// <summary>
    /// Datenbank von vor den Migrationen: fehlende Tabellen, Spalten und Indizes nachrüsten, bis sie der ersten Migration
    /// entspricht, und diese als angewendet eintragen. Alle späteren Änderungen kommen dann über Migrationen.
    /// </summary>
    private async Task AdoptLegacyDatabaseAsync(CancellationToken ct)
    {
        var history = this.GetService<IHistoryRepository>();
        if (await history.ExistsAsync(ct)) return;

        var hasPlayers = await Database
            .SqlQueryRaw<int>("SELECT COUNT(*) AS \"Value\" FROM sqlite_master WHERE type = 'table' AND name = 'Players'")
            .SingleAsync(ct) > 0;
        if (!hasPlayers) return; // neue Datenbank: legt MigrateAsync vollständig an

        await using var transaction = await Database.BeginTransactionAsync(ct);

        var hasTeamId = await Database
            .SqlQueryRaw<int>("SELECT COUNT(*) AS \"Value\" FROM pragma_table_info('Players') WHERE name = 'TeamId'")
            .SingleAsync(ct) > 0;
        if (!hasTeamId) await AddTeamsAsync(ct);

        // Seit Dezember 2026: Index (PlayerId, GameId) statt PlayerId allein.
        await Database.ExecuteSqlRawAsync("""
            CREATE INDEX IF NOT EXISTS "IX_GameEntries_PlayerId_GameId" ON "GameEntries" ("PlayerId", "GameId");
            DROP INDEX IF EXISTS "IX_GameEntries_PlayerId";
            """, ct);

        var initial = Database.GetMigrations().First();
        await Database.ExecuteSqlRawAsync(history.GetCreateIfNotExistsScript(), ct);
        await Database.ExecuteSqlRawAsync(history.GetInsertScript(new HistoryRow(initial, ProductInfo.GetVersion())), ct);
        await transaction.CommitAsync(ct);
    }

    private async Task AddTeamsAsync(CancellationToken ct)
    {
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
