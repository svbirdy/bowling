using System.Net.ServerSentEvents;
using System.Runtime.CompilerServices;

namespace Bowling.Server.Live;

public static class EventEndpoints
{
    /// <summary>
    /// So oft kommt ein <c>ping</c>, wenn nichts passiert. Hält Verbindungen über Proxys offen und lässt den Browser
    /// erkennen, dass eine Verbindung tot ist, etwa nach dem Aufwachen eines Handys.
    /// </summary>
    public static readonly TimeSpan Heartbeat = TimeSpan.FromSeconds(20);

    /// <summary>
    /// Änderungsstrom als Server-Sent Events. Zuerst kommt <c>ready</c>, sobald das Gerät angemeldet ist, danach je
    /// Änderung ein <c>change</c> mit <see cref="DataChangeDto"/> und dazwischen <c>ping</c>.
    /// </summary>
    public static RouteGroupBuilder MapEventEndpoints(this RouteGroupBuilder api)
    {
        api.MapGet("/events", (ChangeFeed feed, IHostApplicationLifetime lifetime, IWebHostEnvironment env, HttpContext http) =>
        {
            http.Response.Headers["X-Accel-Buffering"] = "no";
            // Entwicklung: Nach einem Neustart von dotnet watch schnell wieder verbinden.
            var retry = env.IsDevelopment() ? TimeSpan.FromSeconds(1) : TimeSpan.FromSeconds(3);
            return TypedResults.ServerSentEvents(Stream(feed, retry, http.RequestAborted, lifetime.ApplicationStopping));
        }).WithTags("Live");

        return api;
    }

    private static async IAsyncEnumerable<SseItem<DataChangeDto?>> Stream(
        ChangeFeed feed, TimeSpan retry, CancellationToken requestAborted, CancellationToken stopping,
        [EnumeratorCancellation] CancellationToken enumeration = default)
    {
        // Beim Herunterfahren nicht auf offene Verbindungen warten.
        using var cts = CancellationTokenSource.CreateLinkedTokenSource(requestAborted, stopping, enumeration);
        var ct = cts.Token;
        using var subscription = feed.Subscribe();
        var reader = subscription.Reader;

        yield return new SseItem<DataChangeDto?>(null, "ready") { ReconnectionInterval = retry };

        Task<bool>? waiting = null;
        while (!ct.IsCancellationRequested)
        {
            waiting ??= reader.WaitToReadAsync(ct).AsTask();
            var finished = await Task.WhenAny(waiting, Task.Delay(Heartbeat, ct));
            if (ct.IsCancellationRequested) yield break;

            if (finished != waiting)
            {
                yield return new SseItem<DataChangeDto?>(null, "ping");
                continue;
            }

            if (!await waiting) yield break; // Puffer übergelaufen: Strom beenden, der Browser verbindet sich neu
            waiting = null;
            while (reader.TryRead(out var change)) yield return new SseItem<DataChangeDto?>(change, "change");
        }
    }
}
