using Bowling.Server.Data;
using Microsoft.EntityFrameworkCore;

namespace Bowling.Server.Tests;

/// <summary>Das Schema entsteht nur über Migrationen (Data/Migrations); siehe BowlingDbContext.EnsureSchemaAsync.</summary>
public sealed class SchemaMigrationTests
{
    [Fact]
    public void Every_model_change_has_a_migration()
    {
        using var db = Create(TempPath());
        // Schlägt fehl, wenn sich das Modell geändert hat, ohne dass eine Migration angelegt wurde:
        // dotnet ef migrations add <Name> --project src/Bowling.Server --output-dir Data/Migrations
        Assert.False(db.Database.HasPendingModelChanges(), "Modell geändert, aber keine Migration angelegt.");
    }

    [Fact]
    public async Task Migrations_build_the_same_schema_as_the_model()
    {
        string migrated = TempPath(), created = TempPath();
        try
        {
            await using (var db = Create(migrated)) await db.EnsureSchemaAsync();
            await using (var db = Create(created)) await db.Database.EnsureCreatedAsync();

            await using var a = Create(migrated);
            await using var b = Create(created);
            Assert.Equal(await SchemaAsync(b), await SchemaAsync(a));
            Assert.Empty(await a.Database.GetPendingMigrationsAsync());
        }
        finally
        {
            File.Delete(migrated);
            File.Delete(created);
        }
    }

    [Fact]
    public async Task Database_created_without_migrations_is_adopted_and_keeps_its_data()
    {
        var path = TempPath();
        try
        {
            string before;
            await using (var db = Create(path))
            {
                await db.Database.EnsureCreatedAsync(); // so wurden Datenbanken vor den Migrationen angelegt
                db.Players.Add(new Player { Name = "Alt" });
                await db.SaveChangesAsync();
                before = await SchemaAsync(db);
            }

            await using (var db = Create(path))
            {
                await db.EnsureSchemaAsync();
                await db.EnsureSchemaAsync(); // zweiter Aufruf ist ein No-op

                Assert.Equal(before, await SchemaAsync(db));
                Assert.Equal(db.Database.GetMigrations(), await db.Database.GetAppliedMigrationsAsync());
                Assert.Equal("Alt", await db.Players.Select(p => p.Name).SingleAsync());
            }
        }
        finally
        {
            File.Delete(path);
        }
    }

    private static string TempPath() => Path.Combine(Path.GetTempPath(), $"bowling-schema-{Guid.NewGuid():N}.db");

    private static BowlingDbContext Create(string path) =>
        new(new DbContextOptionsBuilder<BowlingDbContext>().UseSqlite($"Data Source={path};Pooling=False").Options);

    /// <summary>Tabellen und Indizes der Anwendung, ohne die Tabellen von EF für die Migrationen.</summary>
    private static async Task<string> SchemaAsync(BowlingDbContext db) =>
        string.Join("\n", await db.Database
            .SqlQueryRaw<string>("""
                SELECT type || ' ' || name || ': ' || COALESCE(sql, '') AS "Value" FROM sqlite_master
                WHERE name NOT LIKE '__EFMigrations%' AND name NOT LIKE 'sqlite_%' ORDER BY type, name
                """)
            .ToListAsync());
}
