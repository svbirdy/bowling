using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Hosting;

namespace Bowling.Server.Tests;

/// <summary>
/// Das OpenAPI-Dokument ist die Quelle der TypeScript-Typen des Clients (src/bowling.client/openapi.json →
/// src/lib/api-schema.d.ts). Weicht der Server davon ab, schlägt dieser Test fehl. Neu schreiben: in src/bowling.client
/// <c>npm run api:typen</c> (setzt <c>OPENAPI_AKTUALISIEREN=1</c> und erzeugt danach die Typen).
/// </summary>
public sealed class OpenApiDocumentTests : IAsyncLifetime
{
    private const string UpdateVariable = "OPENAPI_AKTUALISIEREN";

    private readonly BowlingAppFactory _factory = new();

    public Task InitializeAsync() => Task.CompletedTask;

    public async Task DisposeAsync() => await _factory.DisposeAsync();

    [Fact]
    public async Task Checked_in_document_matches_the_server()
    {
        using var client = _factory.CreateClient();
        var json = await client.GetStringAsync("/openapi/v1.json");
        var actual = Normalize(json);

        var path = Path.Combine(RepositoryRoot(), "src", "bowling.client", "openapi.json");
        if (Environment.GetEnvironmentVariable(UpdateVariable) == "1")
        {
            await File.WriteAllTextAsync(path, actual);
            return;
        }

        var expected = File.Exists(path) ? Normalize(await File.ReadAllTextAsync(path)) : "";
        Assert.True(expected == actual,
            "src/bowling.client/openapi.json passt nicht zum Server. In src/bowling.client 'npm run api:typen' ausführen und das Ergebnis einchecken.");
    }

    [Fact]
    public async Task Production_does_not_serve_the_document()
    {
        using var production = _factory.WithWebHostBuilder(b => b.UseEnvironment("Production"));
        using var client = production.CreateClient();

        using var response = await client.GetAsync("/openapi/v1.json");

        // Ohne Route landet die Anfrage im SPA-Fallback (index.html bzw. 503 ohne gebautes Frontend), nie beim Dokument.
        Assert.DoesNotContain("\"openapi\"", await response.Content.ReadAsStringAsync());
    }

    /// <summary>
    /// Eingerückt, mit LF und ohne Serveradresse (die hängt davon ab, wo der Server läuft). Beschreibungen aus mehrzeiligen
    /// XML-Kommentaren enthalten die Zeilenenden der Quelldatei; auch dort nur LF, sonst hinge das Dokument vom Checkout ab.
    /// </summary>
    private static string Normalize(string json)
    {
        var document = JsonNode.Parse(json)!.AsObject();
        document.Remove("servers");
        var options = new JsonSerializerOptions
        {
            WriteIndented = true,
            Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
        };
        return document.ToJsonString(options).Replace(@"\r\n", @"\n").ReplaceLineEndings("\n") + "\n";
    }

    private static string RepositoryRoot()
    {
        for (var dir = new DirectoryInfo(AppContext.BaseDirectory); dir is not null; dir = dir.Parent)
        {
            if (File.Exists(Path.Combine(dir.FullName, "Bowling.slnx"))) return dir.FullName;
        }

        throw new InvalidOperationException("Bowling.slnx nicht gefunden.");
    }
}
