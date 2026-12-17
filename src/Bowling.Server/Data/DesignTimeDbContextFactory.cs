using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace Bowling.Server.Data;

/// <summary>
/// Für <c>dotnet ef migrations add</c>: liefert den Kontext, ohne den Server zu starten. Die Datenbank wird dabei nicht
/// geöffnet; Migrationen entstehen allein aus dem Modell und dem Snapshot in <c>Data/Migrations</c>.
/// </summary>
public sealed class DesignTimeDbContextFactory : IDesignTimeDbContextFactory<BowlingDbContext>
{
    public BowlingDbContext CreateDbContext(string[] args) =>
        new(new DbContextOptionsBuilder<BowlingDbContext>().UseSqlite("Data Source=design-time.db").Options);
}
