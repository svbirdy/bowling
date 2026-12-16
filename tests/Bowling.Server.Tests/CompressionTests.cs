using System.Net;

namespace Bowling.Server.Tests;

/// <summary>Komprimierte API-Antworten, aber ein unkomprimierter Live-Kanal.</summary>
public sealed class CompressionTests : IAsyncLifetime
{
    private readonly BowlingAppFactory _factory = new();
    private HttpClient _client = null!;

    public Task InitializeAsync()
    {
        // Ohne automatisches Entpacken, damit die Kodierung der Antwort sichtbar bleibt.
        _client = _factory.CreateDefaultClient();
        return Task.CompletedTask;
    }

    public async Task DisposeAsync() => await _factory.DisposeAsync();

    [Theory]
    [InlineData("gzip")]
    [InlineData("br")]
    public async Task Api_responses_are_compressed_when_the_client_accepts_it(string encoding)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, "/api/stats/history");
        request.Headers.AcceptEncoding.ParseAdd(encoding);

        using var response = await _client.SendAsync(request);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal([encoding], response.Content.Headers.ContentEncoding);
    }

    [Fact]
    public async Task Live_events_are_not_compressed_and_arrive_at_once()
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, "/api/events");
        request.Headers.AcceptEncoding.ParseAdd("gzip, br");

        using var response = await _client.SendAsync(request, HttpCompletionOption.ResponseHeadersRead);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        // Der SSE-Endpunkt meldet ausdrücklich „identity“ (unkomprimiert).
        Assert.All(response.Content.Headers.ContentEncoding, e => Assert.Equal("identity", e));
        using var reader = new StreamReader(await response.Content.ReadAsStreamAsync());
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(10));
        string? line;
        do line = await reader.ReadLineAsync(timeout.Token);
        while (line is not null && !line.StartsWith("event:", StringComparison.Ordinal));
        Assert.Equal("event: ready", line);
    }
}
