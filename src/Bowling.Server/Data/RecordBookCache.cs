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
/// <param name="Players">Kennung, Name und Team aller Spieler, Kennung und Name aller Teams (Prüfsumme).</param>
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
        foreach (var p in await db.Players.AsNoTracking().OrderBy(p => p.Id).Select(p => new { p.Id, p.Name, p.TeamId }).ToListAsync(ct))
        {
            players.Add(p.Id);
            players.Add(p.Name);
            players.Add(p.TeamId);
        }

        // Teams für den Teamvergleich: Namen und, über die Spieler oben, die Zugehörigkeit.
        foreach (var t in await db.Teams.AsNoTracking().OrderBy(t => t.Id).Select(t => new { t.Id, t.Name }).ToListAsync(ct))
        {
            players.Add(t.Id);
            players.Add(t.Name);
        }

        return new DataVersion(changes, games, entries, lastUpdate, players.ToHashCode());
    }
}

/// <summary>
/// Zwischenspeicher für das Rekordbuch. Der vom Zeitraum unabhängige Teil (<see cref="RecordHistory"/>: alle Würfe der
/// ganzen Geschichte, über 20 Jahre gut eine Sekunde) wird einmal je Datenstand berechnet, jeder Zeitraum daraus nur
/// noch seine Bestenlisten. Beides ändert sich nur, wenn jemand Spiele oder Spieler ändert. Gleichzeitige Anfragen
/// teilen sich eine Berechnung.
/// </summary>
public sealed class RecordBookCache(IServiceScopeFactory scopes)
{
    /// <summary>Konfiguration: <c>false</c> schaltet das Vorrechnen beim Start ab (Tests), auch für die übrigen <see cref="RangeCache{T}"/>.</summary>
    public const string WarmUpKey = "Records:WarmUp";

    /// <summary>Höchstens so viele Zeiträume bleiben gespeichert; der am längsten nicht berechnete fällt heraus.</summary>
    public const int MaxRanges = 8;

    private readonly Lock _gate = new();
    private readonly Dictionary<(DateOnly? From, DateOnly? To), Entry> _entries = [];
    private (DataVersion Version, Task<RecordHistory> History)? _history;
    private long _sequence;

    /// <summary>Anzahl der Berechnungen des vom Zeitraum unabhängigen Teils (für Tests).</summary>
    public int Builds { get; private set; }

    /// <summary>Anzahl der Berechnungen je Zeitraum (für Tests).</summary>
    public int RangeBuilds { get; private set; }

    private sealed record Entry(DataVersion Version, Task<RecordBookResult> Result, long Sequence);

    public Task<RecordBookResult> GetAsync(DataVersion version, DateOnly? from, DateOnly? to)
    {
        lock (_gate)
        {
            var key = (from, to);
            if (_entries.TryGetValue(key, out var cached) && cached.Version == version && Usable(cached.Result))
            {
                return cached.Result;
            }

            if (_history is not { } history || history.Version != version || !Usable(history.History))
            {
                Builds++;
                // Eigener Scope: Die Berechnung kann die Anfrage überdauern, die sie ausgelöst hat.
                history = (version, Task.Run(LoadHistoryAsync));
                _history = history;
                // Ergebnisse eines älteren Stands braucht niemand mehr.
                _entries.Clear();
            }

            RangeBuilds++;
            var source = history.History;
            var result = Task.Run(async () => RecordBook.ForRange(await source, from, to));
            _entries[key] = new Entry(version, result, ++_sequence);
            while (_entries.Count > MaxRanges)
            {
                _entries.Remove(_entries.MinBy(e => e.Value.Sequence).Key);
            }

            return result;
        }
    }

    /// <summary>
    /// Rechnet das Rekordbuch für den ganzen Zeitraum vor, damit der erste Aufruf nach dem Start nicht darauf wartet.
    /// </summary>
    public async Task WarmUpAsync(CancellationToken ct = default)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<BowlingDbContext>();
        var feed = scope.ServiceProvider.GetRequiredService<ChangeFeed>();
        var version = await DataVersion.ReadAsync(db, feed, ct);
        await GetAsync(version, null, null).WaitAsync(ct);
    }

    private static bool Usable(Task task) => !task.IsFaulted && !task.IsCanceled;

    private async Task<RecordHistory> LoadHistoryAsync()
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<BowlingDbContext>();
        var entries = await db.GameEntries.AsNoTracking()
            .Where(e => e.IsComplete)
            .Select(e => new RecordInput(e.GameId, e.Game.PlayedOn, e.PlayerId, e.Player.Name, e.Rolls, e.Score, e.Strikes, e.Spares))
            .ToListAsync();
        return RecordBook.Prepare(entries);
    }
}
