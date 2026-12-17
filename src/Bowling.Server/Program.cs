using Bowling.Server.Data;
using Bowling.Server.Endpoints;
using Bowling.Server.Hosting;
using Bowling.Server.Live;
using Microsoft.AspNetCore.ResponseCompression;
using Microsoft.EntityFrameworkCore;
using System.IO.Compression;

var builder = WebApplication.CreateBuilder(args);

// --- Netzwerk: auf allen Schnittstellen lauschen, Rechnername wird zur Laufzeit ermittelt ---
var networkOptions = builder.Configuration.GetSection(NetworkOptions.SectionName).Get<NetworkOptions>() ?? new NetworkOptions();
var network = new NetworkInfo(networkOptions.Port, networkOptions.DevServerPort);
builder.Services.AddSingleton(network);
builder.WebHost.ConfigureKestrel(kestrel => kestrel.ListenAnyIP(network.Port));

// --- Dienste ---
builder.Services.AddDbContext<BowlingDbContext>(options =>
    options.UseSqlite(BowlingDbContext.BuildConnectionString(builder.Configuration, builder.Environment)));
builder.Services.AddSingleton<ChangeFeed>();
builder.Services.AddSingleton<RecordBookCache>();
builder.Services.AddSingleton<FrameStatsCache>();
builder.Services.AddSingleton<PlayerStatsCache>();
builder.Services.AddSingleton<TeamStatsCache>();
builder.Services.AddProblemDetails();
builder.Services.ConfigureHttpJsonOptions(o =>
{
    o.SerializerOptions.PropertyNamingPolicy = System.Text.Json.JsonNamingPolicy.CamelCase;
    // Zahlen nur als Zahlen: Sonst beschreibt das OpenAPI-Dokument jede Zahl auch als Text (integer | string).
    o.SerializerOptions.NumberHandling = System.Text.Json.Serialization.JsonNumberHandling.Strict;
});
// OpenAPI-Dokument unter /openapi/v1.json. Daraus entstehen die TypeScript-Typen des Clients (npm run api:typen).
builder.Services.AddOpenApi();
// Antworten komprimieren (Brotli/gzip): Die Ergebnis-Historie über viele Jahre schrumpft auf etwa ein Zehntel, was im
// WLAN des Vereins den Unterschied macht. Der Live-Kanal (text/event-stream) bleibt unkomprimiert, sonst käme jede
// Änderung erst gepuffert an.
builder.Services.AddResponseCompression();
// Stufe „Optimal“: Brotli packt auf „Fastest“ schlechter als gzip (Historie über 20 Jahre: 3,6 statt 2,5 MB).
builder.Services.Configure<BrotliCompressionProviderOptions>(o => o.Level = CompressionLevel.Optimal);
builder.Services.Configure<GzipCompressionProviderOptions>(o => o.Level = CompressionLevel.Optimal);

var app = builder.Build();

using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<BowlingDbContext>();
    await db.EnsureSchemaAsync();

    // Demodaten: nur mit Database:SeedDemoData=true und nur in eine leere Datenbank.
    if (app.Configuration.GetValue<bool>(DemoDataSeeder.ConfigKey))
    {
        var logger = app.Services.GetRequiredService<ILoggerFactory>().CreateLogger("Bowling");
        var options = DemoDataOptions.FromSize(app.Configuration[DemoDataOptions.SizeConfigKey]);
        if (await DemoDataSeeder.SeedAsync(db, options) is { } seeded)
        {
            logger.LogInformation(
                "Demodaten angelegt: {Teams} Teams, {Players} Spieler, {Games} Spiele, {Entries} Spielzettel.",
                seeded.Teams, seeded.Players, seeded.Games, seeded.Entries);
        }
        else
        {
            logger.LogInformation("Demodaten übersprungen: Die Datenbank enthält bereits Daten.");
        }
    }
}

// Entwicklung: Nach einem Hot Reload (dotnet watch, ohne Neustart) die Live-Verbindungen trennen. Die Browser
// verbinden sich neu und laden ihre Daten mit dem geänderten Backend-Code.
if (app.Environment.IsDevelopment())
{
    var feed = app.Services.GetRequiredService<ChangeFeed>();
    Action disconnect = feed.DisconnectAll;
    HotReloadNotifier.Updated += disconnect;
    app.Lifetime.ApplicationStopping.Register(() => HotReloadNotifier.Updated -= disconnect);
}

app.UseResponseCompression();
app.UseExceptionHandler();
app.UseStatusCodePages();

// Im Produktivmodus liefert ASP.NET Core die gebaute React-App aus wwwroot aus (entsteht beim dotnet publish).
// Im Debug-Modus übernimmt das der Vite-Dev-Server (Hot Reload); siehe Fallback unten.
if (!app.Environment.IsDevelopment())
{
    app.UseDefaultFiles();
    app.UseStaticFiles();
}

// --- API ---
// OpenAPI-Dokument nur in der Entwicklung (Quelle der Client-Typen, npm run api:typen); im Betrieb braucht es niemand.
if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
}

var api = app.MapGroup("/api");
api.MapInfoAndStatsEndpoints();
api.MapPlayerEndpoints();
api.MapTeamEndpoints();
api.MapGameEndpoints();
api.MapEventEndpoints();
app.MapFallback("/api/{**path}", () => Results.NotFound());

// --- SPA-Fallback (Client-Routing) ---
app.MapFallback((HttpContext context, IWebHostEnvironment env) =>
{
    if (env.IsDevelopment())
    {
        // Debug: Anfragen an den Backend-Port auf den Vite-Dev-Server umleiten (gleicher Host).
        var host = context.Request.Host.Host;
        return Results.Redirect($"http://{host}:{network.DevServerPort}{context.Request.Path}{context.Request.QueryString}");
    }

    var index = env.WebRootFileProvider.GetFileInfo("index.html");
    return index is { Exists: true, PhysicalPath: not null }
        ? Results.File(index.PhysicalPath, "text/html; charset=utf-8")
        : Results.Problem(
            "Kein Frontend in wwwroot. Die Anwendung mit 'dotnet publish -c Release' veröffentlichen und aus dem Publish-Ordner starten.",
            statusCode: StatusCodes.Status503ServiceUnavailable);
});

app.Lifetime.ApplicationStarted.Register(() =>
{
    var logger = app.Services.GetRequiredService<ILoggerFactory>().CreateLogger("Bowling");
    if (app.Configuration.GetValue(RecordBookCache.WarmUpKey, true))
    {
        // Rekorde, Frames, Spieler- und Teamstatistik im Hintergrund vorrechnen: Über viele Jahre dauert das sonst beim ersten Aufruf Sekunden.
        _ = Task.Run(async () =>
        {
            try
            {
                await app.Services.GetRequiredService<RecordBookCache>().WarmUpAsync(app.Lifetime.ApplicationStopping);
                await app.Services.GetRequiredService<FrameStatsCache>().WarmUpAsync(app.Lifetime.ApplicationStopping);
                await app.Services.GetRequiredService<PlayerStatsCache>().WarmUpAsync(app.Lifetime.ApplicationStopping);
                await app.Services.GetRequiredService<TeamStatsCache>().WarmUpAsync(app.Lifetime.ApplicationStopping);
            }
            catch (Exception e) when (e is not OperationCanceledException)
            {
                logger.LogWarning(e, "Rekorde konnten nicht vorgerechnet werden");
            }
        });
    }

    logger.LogInformation("Umgebung: {Environment}", app.Environment.EnvironmentName);
    logger.LogInformation("Rechnername: {HostName}{Fqdn}", network.HostName,
        network.FullyQualifiedHostName is { } fqdn ? $" ({fqdn})" : string.Empty);
    logger.LogInformation("Im Netzwerk erreichbar (Backend/API): {Url}", network.Url);
    if (app.Environment.IsDevelopment())
    {
        logger.LogInformation("Frontend (Vite-Dev-Server): {DevUrl}", network.DevServerUrl);
    }
    else
    {
        logger.LogInformation("Frontend: {Url}", network.Url);
    }

    if (network.IpAddresses.Count > 0)
    {
        logger.LogInformation("IP-Adressen: {Ips}", string.Join(", ", network.IpAddresses));
    }
});

await app.RunAsync();

public partial class Program;
