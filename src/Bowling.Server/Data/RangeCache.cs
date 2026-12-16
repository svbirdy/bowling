namespace Bowling.Server.Data;

/// <summary>
/// Zwischenspeicher für eine Auswertung je Zeitraum, gültig bis sich Spiele oder Spieler ändern
/// (<see cref="DataVersion"/>). Gleichzeitige Anfragen teilen sich eine Berechnung; sie läuft in einem eigenen Scope
/// und kann die Anfrage überdauern, die sie ausgelöst hat.
/// </summary>
public abstract class RangeCache<T>(IServiceScopeFactory scopes)
{
    /// <summary>Höchstens so viele Zeiträume bleiben gespeichert; der am längsten nicht berechnete fällt heraus.</summary>
    public const int MaxRanges = 8;

    private readonly Lock _gate = new();
    private readonly Dictionary<(DateOnly? From, DateOnly? To), Entry> _entries = [];
    private long _sequence;

    /// <summary>Anzahl der bisherigen Berechnungen (für Tests).</summary>
    public int Builds { get; private set; }

    private sealed record Entry(DataVersion Version, Task<T> Result, long Sequence);

    public Task<T> GetAsync(DataVersion version, DateOnly? from, DateOnly? to)
    {
        lock (_gate)
        {
            var key = (from, to);
            if (_entries.TryGetValue(key, out var cached) && cached.Version == version && !cached.Result.IsFaulted && !cached.Result.IsCanceled)
            {
                return cached.Result;
            }

            Builds++;
            var result = Task.Run(async () =>
            {
                await using var scope = scopes.CreateAsyncScope();
                return await BuildAsync(scope.ServiceProvider.GetRequiredService<BowlingDbContext>(), from, to);
            });
            _entries[key] = new Entry(version, result, ++_sequence);
            while (_entries.Count > MaxRanges)
            {
                _entries.Remove(_entries.MinBy(e => e.Value.Sequence).Key);
            }

            return result;
        }
    }

    /// <summary>Rechnet den ganzen Zeitraum vor, damit der erste Aufruf nach dem Start nicht darauf wartet.</summary>
    public async Task WarmUpAsync(CancellationToken ct = default)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<BowlingDbContext>();
        var version = await DataVersion.ReadAsync(db, scope.ServiceProvider.GetRequiredService<Live.ChangeFeed>(), ct);
        await GetAsync(version, null, null).WaitAsync(ct);
    }

    protected abstract Task<T> BuildAsync(BowlingDbContext db, DateOnly? from, DateOnly? to);
}
