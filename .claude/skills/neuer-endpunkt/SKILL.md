---
name: neuer-endpunkt
description: Checkliste für einen neuen oder geänderten API-Endpunkt bzw. ein DTO im Bowling-Server, vom C#-Record über OpenAPI und erzeugte TypeScript-Typen bis zum Aufruf in api.ts und den Tests. Laden vor jeder Änderung in src/Bowling.Server/Endpoints, Contracts.cs oder am Datenmodell.
---

# Neuer oder geänderter Endpunkt

## Server (`src/Bowling.Server`)

1. Endpunkt in der passenden Datei unter `Endpoints/` (`Map…Endpoints`, Gruppe mit `WithTags`). Vorbild:
   `TeamEndpoints.cs`. Rückgaben typisiert als `Task<Results<Ok<…>, NotFound, ValidationProblem, …>>` mit
   `TypedResults`, damit OpenAPI alle Antworten kennt. `CancellationToken` durchreichen, Lesen mit `AsNoTracking()`.
2. DTOs als `sealed record` in `Endpoints/Contracts.cs`. Jedes Feld mit XML-Kommentar (`/// <param name="…">`), daraus
   werden die Beschreibungen im OpenAPI-Dokument und in `api-schema.d.ts`.
3. Schreibende Endpunkte: nach `SaveChangesAsync` `feed.Publish(http, "<entity>", "<action>", id, affectsResults: …)`.
   `affectsResults: false` nur, wenn sich keine Auswertung ändert (z. B. neues, leeres Team).
4. Statistik: Zeitraum mit `StatsFilter`; teure Auswertungen über einen `*Cache` in `Data/` (gültig per `DataVersion`).
   Rechenlogik ohne Datenbank gehört nach `Domain/`.
5. Neue Tabelle oder Spalte: Bestehende Datenbanken haben keine Migrationen. `BowlingDbContext.EnsureSchemaAsync`
   muss sie nachrüsten (Vorbild `AddTeamsAsync`), Test wie `SchemaUpgradeTests` in `TeamTests.cs`.

## Vertrag und Client (`src/bowling.client`)

6. `npm run api:typen`: erzeugt `openapi.json` und `src/lib/api-schema.d.ts` neu. Beide mit einchecken, Diff ansehen.
7. `src/lib/types.ts`: nur einen Namen vergeben (`export type X = XDto`), nie Felder von Hand schreiben.
8. `src/lib/api.ts`: Aufruf im Objekt `api` über `send(client.GET/POST/PUT/DELETE('/api/…', …))`. Ändert der Aufruf
   Daten, die Auswertungen betreffen, in `changing(…)` einwickeln.

## Tests und Abschluss

9. Server: Test in `tests/Bowling.Server.Tests` mit `BowlingAppFactory` (siehe `TeamTests.cs`), Domain-Logik direkt.
   `OpenApiDocumentTests` vergleicht `openapi.json` mit dem Server und schlägt fehl, wenn Schritt 6 fehlt.
10. Client: Logik in `src/lib` mit `*.test.ts`; `npm run api:pruefen` prüft, dass die Typen zu `openapi.json` passen.
11. `dotnet test tests/Bowling.Server.Tests` und `npm run pruefen`. Sehen Anwender etwas davon oder rechnet etwas
    anders, das Handbuch im selben Commit anpassen (CLAUDE.md „Anwenderhandbuch“).
