using System.Threading.Channels;

namespace Bowling.Server.Live;

/// <summary>Eine Änderung an Spielen, Spielern oder Teams, wie sie an verbundene Geräte gemeldet wird.</summary>
/// <param name="Entity"><c>game</c>, <c>player</c> oder <c>team</c>.</param>
/// <param name="Action"><c>created</c>, <c>updated</c> oder <c>deleted</c>.</param>
/// <param name="UpdatedAtUtc">Neuer Stand eines Spiels (sonst <c>null</c>).</param>
/// <param name="Origin">Kennung des Browser-Tabs, der die Änderung ausgelöst hat (Header <c>X-Client-Id</c>).</param>
/// <param name="AffectsResults">
/// Ändert die Auswertungen: abgeschlossene Ergebnisse (Spieler, Punkte, Datum), Namen oder Teams. Ein weiterer Wurf in
/// einem laufenden Spiel tut das nicht – Statistikseiten müssen dann nicht neu laden.
/// </param>
public sealed record DataChangeDto(string Entity, string Action, int Id, DateTime? UpdatedAtUtc, string? Origin, bool AffectsResults = true);

/// <summary>
/// Verteilt Änderungen an alle verbundenen Geräte (siehe <c>GET /api/events</c>). Jeder Abonnent hat einen begrenzten
/// Puffer. Kommt ein Gerät nicht hinterher, wird sein Strom beendet. Der Browser verbindet sich dann neu und lädt alles
/// frisch, statt still Änderungen zu verpassen.
/// </summary>
public sealed class ChangeFeed
{
    public const int SubscriberBuffer = 256;
    public const string ClientIdHeader = "X-Client-Id";
    private const int MaxClientIdLength = 64;

    private readonly Lock _gate = new();
    private readonly HashSet<Channel<DataChangeDto>> _subscribers = [];
    private long _version;

    /// <summary>Zahl der bisher gemeldeten Änderungen: Zwischenspeicher erkennen daran, dass sich Daten geändert haben.</summary>
    public long Version => Interlocked.Read(ref _version);

    public int SubscriberCount
    {
        get
        {
            lock (_gate) return _subscribers.Count;
        }
    }

    public Subscription Subscribe()
    {
        var channel = Channel.CreateBounded<DataChangeDto>(new BoundedChannelOptions(SubscriberBuffer)
        {
            SingleReader = true,
            FullMode = BoundedChannelFullMode.Wait, // TryWrite schlägt dann fehl → Strom beenden (siehe Publish)
        });
        lock (_gate) _subscribers.Add(channel);
        return new Subscription(this, channel);
    }

    public void Publish(DataChangeDto change)
    {
        Interlocked.Increment(ref _version);
        Channel<DataChangeDto>[] subscribers;
        lock (_gate) subscribers = [.. _subscribers];

        foreach (var channel in subscribers)
        {
            if (!channel.Writer.TryWrite(change)) channel.Writer.TryComplete();
        }
    }

    /// <summary>Meldet eine Änderung; der Ursprung wird aus dem Header der auslösenden Anfrage gelesen.</summary>
    public void Publish(HttpContext http, string entity, string action, int id, DateTime? updatedAtUtc = null, bool affectsResults = true)
    {
        var origin = http.Request.Headers[ClientIdHeader].ToString();
        Publish(new DataChangeDto(entity, action, id, updatedAtUtc,
            origin.Length is > 0 and <= MaxClientIdLength ? origin : null, affectsResults));
    }

    /// <summary>
    /// Beendet alle Ströme. Die Browser verbinden sich neu und laden alles frisch (in der Entwicklung nach einem Hot
    /// Reload des Backends).
    /// </summary>
    public void DisconnectAll()
    {
        Channel<DataChangeDto>[] subscribers;
        lock (_gate) subscribers = [.. _subscribers];

        foreach (var channel in subscribers) channel.Writer.TryComplete();
    }

    private void Remove(Channel<DataChangeDto> channel)
    {
        lock (_gate) _subscribers.Remove(channel);
        channel.Writer.TryComplete();
    }

    public sealed class Subscription(ChangeFeed feed, Channel<DataChangeDto> channel) : IDisposable
    {
        public ChannelReader<DataChangeDto> Reader => channel.Reader;

        public void Dispose() => feed.Remove(channel);
    }
}
