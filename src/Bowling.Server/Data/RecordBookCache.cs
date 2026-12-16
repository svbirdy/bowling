using Bowling.Server.Domain;
using Bowling.Server.Live;
using Microsoft.EntityFrameworkCore;

namespace Bowling.Server.Data;

/// <summary>
/// Stand der Daten, von dem das Rekordbuch abhängt. Ändert sich einer der Werte, ist ein gespeichertes Rekordbuch
/// veraltet.
/// </summary>
/// <param name="Changes">Über die API gemeldete Änderungen (<see cref="ChangeFeed.Version"/>), etwa Umbenennungen.</param>
/// <param name="Games">Zahl der Spiele: Anlegen und Löschen.</param>
/// <param name="Entries">Zahl der Spielzettel.</param>
/// <param name="LastUpdate">Jüngster Änderungszeitpunkt eines Spiels: jede Änderung an Würfen, Spielern oder Datum.</param>
/// <param name="Players">Kennung und Name aller Spieler (Prüfsumme).</param>
/// <remarks>
/// Der Fingerabdruck aus der Datenbank erfasst auch Änderungen, die nicht über die API laufen (Demodaten, Tests);
/// der Zähler auch solche, die er übersehen könnte. Unbemerkt bliebe nur, wer an der API vorbei Würfe eines
/// bestehenden Spiels ändert, ohne dessen <c>UpdatedAtUtc</c> zu setzen – bis zum Neustart des Servers.
/// </remarks>
public sealed record DataVersion(long Changes, int Games, int Entries, DateTime? LastUpdate, int Players)
{
    public static async Task<DataVersion> ReadAsync(BowlingDbContext db, ChangeFeed feed, CancellationToken ct)
    {
        // Zuerst der Zähler: Eine Änderung während des Lesens macht den Stand höchstens zu früh ungültig, nie zu spät.
        var changes = feed.Version;
        var games = await db.Games.CountAsync(ct);
        var lastUpdate = await db.Games.MaxAsync(g => (DateTime?)g.UpdatedAtUtc, ct);
        var entries = await db.GameEntries.CountAsync(ct);
        var players = new HashCode();
        foreach (var p in await db.Players.AsNoTracking().OrderBy(p => p.Id).Select(p => new { p.Id, p.Name }).ToListAsync(ct))
        {
            players.Add(p.Id);
            players.Add(p.Name);
        }

        return new DataVersion(changes, games, entries, lastUpdate, players.ToHashCode());
    }
}

/// <summary>
/// Zwischenspeicher für das Rekordbuch je Zeitraum. Es wird aus allen Würfen der ganzen Geschichte berechnet (über
/// 20 Jahre fast eine Sekunde), ändert sich aber nur, wenn jemand Spiele oder Spieler ändert. Gleichzeitige Anfragen
/// teilen sich eine Berechnung.
/// </summary>
public sealed class RecordBookCache(IServiceScopeFactory scopes)
{
    /// <summary>Höchstens so viele Zeiträume bleiben gespeichert; der am längsten nicht berechnete fällt heraus.</summary>
    public const int MaxRanges = 8;

    private readonly Lock _gate = new();
    private readonly Dictionary<(DateOnly? From, DateOnly? To), Entry> _entries = [];
    private long _sequence;

    /// <summary>Anzahl der bisherigen Berechnungen (für Tests).</summary>
    public int Builds { get; private set; }

    private sealed record Entry(DataVersion Version, Task<RecordBookResult> Result, long Sequence);

    public Task<RecordBookResult> GetAsync(DataVersion version, DateOnly? from, DateOnly? to)
    {
        lock (_gate)
        {
            var key = (from, to);
            if (_entries.TryGetValue(key, out var cached) && cached.Version == version && !cached.Result.IsFaulted && !cached.Result.IsCanceled)
            {
                return cached.Result;
            }

            Builds++;
            // Eigener Scope: Die Berechnung kann die Anfrage überdauern, die sie ausgelöst hat.
            var result = Task.Run(() => BuildAsync(from, to));
            _entries[key] = new Entry(version, result, ++_sequence);
            while (_entries.Count > MaxRanges)
            {
                _entries.Remove(_entries.MinBy(e => e.Value.Sequence).Key);
            }

            return result;
        }
    }

    private async Task<RecordBookResult> BuildAsync(DateOnly? from, DateOnly? to)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<BowlingDbContext>();
        var entries = await db.GameEntries.AsNoTracking()
            .Where(e => e.IsComplete)
            .Select(e => new RecordInput(e.GameId, e.Game.PlayedOn, e.PlayerId, e.Player.Name, e.Rolls, e.Score, e.Strikes, e.Spares))
            .ToListAsync();
        return RecordBook.Build(entries, from, to);
    }
}
