# Bowling – Ergebnisverwaltung

Verwaltung von Bowling-Spielergebnissen: Spieler anlegen, Spiele mit mehreren Spielern Wurf für Wurf
erfassen (mit Live-Wertung inkl. Strike/Spare-Bonus und 10. Frame) und Statistiken auswerten.

| Teil      | Technik                                                         |
|-----------|-----------------------------------------------------------------|
| Frontend  | React 19.3, TypeScript 7.0, Vite 8.4 (`src/bowling.client`)     |
| Backend   | ASP.NET Core / .NET 11, EF Core 11 + SQLite (`src/Bowling.Server`) |
| Tests     | xUnit (`tests/Bowling.Server.Tests`) – Wertungslogik            |

## Entwickeln in VS Code

`Strg+Umschalt+P` → **Tasks: Run Task**:

| Task | Was passiert | Adresse im Netzwerk |
|------|--------------|---------------------|
| **Bowling: Debug starten** (Standard-Build-Task, `Strg+Umschalt+B`) | `dotnet watch` (Development, Port 5080) + Vite-Dev-Server mit Hot Reload (Port 5173), `/api` wird an das Backend weitergeleitet; danach öffnet sich die App im Standardbrowser | `http://<rechnername>:5173` |
| **Bowling: Produktiv starten** | React-Build → `src/Bowling.Server/wwwroot`, `dotnet publish -c Release` → `artifacts/publish`, Start mit `ASPNETCORE_ENVIRONMENT=Production`; ASP.NET Core liefert die App aus `wwwroot` aus | `http://<rechnername>:5080` |

Alternativ über **Ausführen und Debuggen (F5)**, ohne zusätzliche Erweiterung:
- *Bowling: Entwicklung (Backend + Frontend)* – startet `dotnet watch` und Vite in je einem Terminal. Sobald
  Vite bereit ist, öffnet sich die App im Standardbrowser.
- *Bowling: Produktiv (Backend + Frontend)* – Release-Build inkl. React → wwwroot, Start mit Production,
  Browser öffnet sich.

Stoppen (Umschalt+F5) beendet jeweils alles gemeinsam. Für Breakpoints im C#-Code wird die
C#-Erweiterung (`ms-dotnettools.csharp`) benötigt; sie ist nicht Voraussetzung.

Weitere Tasks: `frontend: build (wwwroot)`, `prod: publish (Release)`, `test: Backend`, `netzwerk: Firewall freigeben (Admin)`.

## Erreichbarkeit über den Rechnernamen

Der Rechnername wird **bei jedem Start aktiv ermittelt** (nicht konfiguriert):
- Backend: `Dns.GetHostName()` → Kestrel lauscht auf allen Schnittstellen; die URL `http://<rechnername>:<port>` wird beim Start geloggt und unter `/api/info` bereitgestellt.
- Vite: `os.hostname()` in `vite.config.ts` → wird als erlaubter Host eingetragen (Vite blockiert sonst fremde Host-Header) und beim Start als `➜ Hostname:` ausgegeben.
- Die Oberfläche zeigt die Adresse unten im Footer an.

Firewall: Vite läuft unter `node.exe`, das Backend unter `dotnet.exe`. Windows fragt beim ersten Lauschen
im Netz, ob das Programm zugelassen werden soll. Mit diesen Programm-Regeln („Node.js JavaScript Runtime“,
„.NET Host“) ist nichts weiter nötig. Fehlen sie auf einem anderen Rechner, legt der Task
**netzwerk: Firewall freigeben (Admin)** bzw. `scripts/firewall-freigabe.ps1` alternativ Port-Regeln an
(Standard: Profile Privat/Domäne, mit `-Profiles Private,Domain,Public` auch Öffentlich).

**Vom Handy nicht erreichbar?** Auf dem iPhone brauchen Browser außer Safari (Chrome, Firefox, Edge …) die
Erlaubnis *Einstellungen → Datenschutz & Sicherheit → Lokales Netzwerk*. Ohne sie verlassen die Anfragen
das Telefon gar nicht. Nach iOS-Updates oder einer Neuinstallation der App kann sie fehlen.

Ports ändern: `Network:Port` / `Network:DevServerPort` in `appsettings.json` bzw. Umgebungsvariablen
`BOWLING_API_PORT` / `BOWLING_DEV_PORT` für Vite.

## Build-Integration React → wwwroot

- `npm run build` (in `src/bowling.client`) schreibt direkt nach `src/Bowling.Server/wwwroot` (`build.outDir`).
- `dotnet build/publish -c Release` führt das automatisch aus (Target `BuildSpa` im `.csproj`, abschaltbar mit `-p:SkipSpaBuild=true`).
- Im Debug-Modus wird `wwwroot` nicht benutzt; Aufrufe von Seiten auf Port 5080 leiten auf den Vite-Dev-Server um.

## Daten

SQLite: Debug → `src/Bowling.Server/App_Data/bowling.dev.db`, Produktiv-Task → `data/bowling.db`
(einstellbar über `Database:Path`). Das Schema wird beim Start automatisch angelegt.

## API (Auszug)

`GET /api/info` · `GET|POST /api/players` · `PUT|DELETE /api/players/{id}` ·
`GET|POST /api/games` (`?playerId=`) · `GET|PUT|DELETE /api/games/{id}` · `GET /api/stats`

Ein Spiel wird als Liste der umgeworfenen Pins pro Wurf gespeichert, z. B. `[10, 7, 3, 9, 0]`;
Punkte, Strikes und Spares berechnet der Server (`Domain/BowlingScorer.cs`).
