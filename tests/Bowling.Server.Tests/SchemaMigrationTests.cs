using Bowling.Server.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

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
        string path = TempPath(), fresh = TempPath();
        try
        {
            string expected;
            await using (var db = Create(fresh))
            {
                await db.EnsureSchemaAsync();
                expected = await SchemaAsync(db);
            }

            await using (var db = Create(path))
            {
                await CreateLikeBeforeMigrationsAsync(db);
                await db.Database.ExecuteSqlRawAsync("""INSERT INTO "Players" ("Name", "CreatedAtUtc") VALUES ('Alt', '2020-01-01');""");
            }

            await using (var db = Create(path))
            {
                await db.EnsureSchemaAsync();
                await db.EnsureSchemaAsync(); // zweiter Aufruf ist ein No-op

                Assert.Equal(expected, await SchemaAsync(db));
                Assert.Equal(db.Database.GetMigrations(), await db.Database.GetAppliedMigrationsAsync());
                Assert.Equal("Alt", await db.Players.Select(p => p.Name).SingleAsync());
            }
        }
        finally
        {
            File.Delete(path);
            File.Delete(fresh);
        }
    }

    /// <summary>
    /// Schema, wie es EnsureCreated vor den Migrationen anlegte: das der ersten Migration, ohne Historie. (EnsureCreated
    /// selbst legte heute schon das Schema späterer Migrationen an, die dann ein zweites Mal liefen.)
    /// </summary>
    private static async Task CreateLikeBeforeMigrationsAsync(BowlingDbContext db)
    {
        await db.GetService<IMigrator>().MigrateAsync(db.Database.GetMigrations().First());
        await db.Database.ExecuteSqlRawAsync("""DROP TABLE "__EFMigrationsHistory";""");
    }

    private static string TempPath() => Path.Combine(Path.GetTempPath(), $"bowling-schema-{Guid.NewGuid():N}.db");

    private static BowlingDbContext Create(string path) =>
        new(new DbContextOptionsBuilder<BowlingDbContext>().UseSqlite($"Data Source={path};Pooling=False").Options);

    /// <summary>
    /// Tabellen (Spalten nach Namen, Fremdschlüssel) und Indizes der Anwendung, ohne die Tabellen von EF für die
    /// Migrationen. Spalten nach Namen, weil eine Migration neue Spalten hinten anhängt, EnsureCreated sie aber nach dem
    /// Modell ordnet.
    /// </summary>
    private static async Task<string> SchemaAsync(BowlingDbContext db) =>
        string.Join("\n", await db.Database
            .SqlQueryRaw<string>("""
                WITH tables AS (
                    SELECT name FROM sqlite_master
                    WHERE type = 'table' AND name NOT LIKE '__EFMigrations%' AND name NOT LIKE 'sqlite_%')
                SELECT 'column ' || t.name || '.' || c.name || ': ' || c.type || ' notnull=' || c."notnull"
                    || ' default=' || COALESCE(c.dflt_value, '-') || ' pk=' || c.pk AS "Value"
                FROM tables t JOIN pragma_table_info(t.name) c
                UNION ALL
                SELECT 'foreign key ' || t.name || '.' || f."from" || ' -> ' || f."table" || '.' || f."to"
                    || ' on delete ' || f.on_delete
                FROM tables t JOIN pragma_foreign_key_list(t.name) f
                UNION ALL
                SELECT 'index ' || name || ': ' || COALESCE(sql, '') FROM sqlite_master
                WHERE type = 'index' AND name NOT LIKE 'sqlite_%' AND tbl_name NOT LIKE '__EFMigrations%'
                ORDER BY 1
                """)
            .ToListAsync());
}
