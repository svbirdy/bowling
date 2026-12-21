# Bowling – Ergebnisverwaltung

Verwaltung von Bowling-Spielergebnissen: Spieler anlegen, Spiele mit mehreren Spielern Wurf für Wurf
erfassen (mit Live-Wertung inkl. Strike/Spare-Bonus und 10. Frame) und Statistiken auswerten.

**Handbuch für Anwender:** im [Wiki](../../wiki) (Quelle: [`docs/handbuch`](docs/handbuch), siehe
[Anwenderhandbuch](#anwenderhandbuch)).

| Teil      | Technik                                                         |
|-----------|-----------------------------------------------------------------|
| Frontend  | React 19.3, TypeScript 7.0, Vite 8.4 (`src/bowling.client`)     |
| Backend   | ASP.NET Core / .NET 11, EF Core 11 + SQLite (`src/Bowling.Server`) |
| Tests     | xUnit (`tests/Bowling.Server.Tests`) – Wertungslogik; Vitest (`npm test` in `src/bowling.client`) – Handicap, Quoten, Farbkontraste (beide in GitHub Actions, Workflow „Tests“); Playwright + axe (`npm run test:a11y`) – WCAG 2.2 AA auf allen Seiten, läuft samt Kontrasttest bei jedem Push in GitHub Actions |

## Erste Schritte

Voraussetzungen: [.NET SDK 11](https://dotnet.microsoft.com/download) (ab der Version in `global.json`) und
[Node.js](https://nodejs.org) (ab der Version in `.nvmrc`). Danach im Repo:

```sh
node scripts/einrichten.mjs
```

Das Skript prüft Node und .NET SDK, stellt die dotnet-Tools bereit (`dotnet tool restore`: `dotnet-ef`, C#-Sprachserver
`csharp-ls`), holt die NuGet-Pakete von Server und Tests (`dotnet restore`), installiert die npm-Pakete des Clients und
Chromium für die Browsertests. Unter Windows meldet es außerdem, welche Updates winget bzw. npm für Node, .NET SDK und
Claude Code anbietet (das Repo verlangt nur Mindestversionen, Sicherheitspatches dafür kommen nicht über das Repo);
`--system` installiert das .NET SDK-Update gleich mit. Es ist beliebig oft ausführbar
und bringt alles auf den Stand des Repos: Was schon passt, überspringt es.

**Danach genügt `git pull`** (auch der Sync-Knopf von VS Code): Das Skript schaltet einmal die Git-Hooks in
`.githooks` ein (`core.hooksPath`). Ändert ein Pull, Rebase oder Branchwechsel ein Lockfile oder eine Versionsdatei
(`package-lock.json`, `packages.lock.json`, `.config/dotnet-tools.json`, `.nvmrc`, `global.json`, Graphify), läuft das
Skript von selbst (`scripts/nach-git.mjs`), sonst passiert nichts. Abschalten: `git config bowling.githooks false`
und `git config --unset core.hooksPath`; einmalig: Umgebungsvariable `BOWLING_EINRICHTEN=aus`. `--graphify` installiert
zusätzlich den freiwilligen Code-Graphen für Claude (siehe [unten](#claude-code-code-graph-graphify)), `--neu` legt
`node_modules` ganz neu an.

**Wartungsblick in Claude Code:** `/werkzeuge-aktualisieren`, etwa einmal pro Woche, nicht nach jedem Pull (das
erledigen die Git-Hooks). Er meldet, was ein Pull nicht abdeckt: Updates für Node, .NET SDK und Claude Code
(`/werkzeuge-aktualisieren system` installiert das .NET SDK-Update), offene Pull Requests von Dependabot, die auf einen
Menschen warten, geänderte Plugins für Claude Code und ob ein Neustart nötig ist. Nebenbei holt er `main` (nur auf
`main` ohne offene Änderungen) und zieht die Werkzeuge nach. Neuere Versionen als `main` holt er bewusst nicht: Die
kämen ungeprüft ([Abhängigkeiten aktuell halten](#abhängigkeiten-aktuell-halten)). `/werkzeuge-aktualisieren graphify`
installiert Graphify.

Unter Windows sperren laufende Sprachserver (Claude Code, VS Code) und Vite ihre Dateien in `node_modules`. Müssen dort
Pakete getauscht werden, stellt das Skript `node_modules` nach `.node_modules-alt` beiseite und installiert neu. Die
laufenden Programme arbeiten bis zu ihrem Neustart mit der alten Kopie; danach Claude Code und VS Code („Developer:
Reload Window“) neu starten. Die alte Kopie räumt der nächste Lauf weg.

Wo welche Version steht (jeweils nur dort ändern; Dependabot schlägt montags neue Versionen vor, außer für Node, .NET
SDK und Graphify):

| Werkzeug | Version in |
|----------|------------|
| Node.js (lokal und in der CI) | `.nvmrc` |
| .NET SDK | `global.json` (Mindestversion, neuere 11er gehen auch), CI: neuestes 11.0.x |
| `csharp-ls`, `dotnet-ef` | `.config/dotnet-tools.json` |
| TypeScript (auch Sprachserver), Oxlint, Vite, Playwright … | `src/bowling.client/package.json` und `package-lock.json` |
| Graphify | `scripts/graph.mjs` (`GRAPHIFY_VERSION`) |
| Plugins für Claude Code | `.claude/plugins/*/.claude-plugin/plugin.json` (`version`) |

## Entwickeln in VS Code

`Strg+Umschalt+P` → **Tasks: Run Task**:

| Task | Was passiert | Adresse im Netzwerk |
|------|--------------|---------------------|
| **Bowling: Debug starten** (Standard-Build-Task, `Strg+Umschalt+B`) | `dotnet watch` (Development, Port 5081) + Vite-Dev-Server mit Hot Reload (Port 5173), `/api` wird an das Backend weitergeleitet; danach öffnet sich die App im Standardbrowser | `http://<rechnername>:5173` |
| **Bowling: Produktiv starten** | `dotnet publish -c Release` → `artifacts/publish` (baut die React-App mit und legt sie nach `artifacts/publish/wwwroot`), Start mit `ASPNETCORE_ENVIRONMENT=Production`; ASP.NET Core liefert die App aus `wwwroot` aus; danach öffnet sich die App im Standardbrowser | `http://<rechnername>:5080` |

Debug und Produktiv belegen verschiedene Ports (Debug-Backend 5081 + Vite 5173, Produktiv 5080) und eigene
Datenbanken; sie können gleichzeitig laufen und öffnen sich jeweils in einem eigenen Browser-Tab.

Alternativ über **Ausführen und Debuggen (F5)**, ohne zusätzliche Erweiterung:
- *Bowling: Entwicklung (Backend + Frontend)* – startet `dotnet watch` und Vite in je einem Terminal. Sobald
  Vite bereit ist, öffnet sich die App im Standardbrowser.
- *Bowling: Produktiv (Backend + Frontend)* – Release-Build inkl. React → `artifacts/publish`, Start mit Production,
  Browser öffnet sich.

Stoppen (Umschalt+F5) beendet jeweils alles gemeinsam.

Vor dem Commit: **`npm run pruefen`** in `src/bowling.client` (Typen, Oxlint, Vitest; wenige Sekunden) und
`dotnet test tests/Bowling.Server.Tests`.

### Hot Reload im Debug-Modus

- **Frontend**: Vite tauscht geänderte Komponenten per Fast Refresh aus, der Zustand (z. B. ein offener Spielzettel) bleibt erhalten.
- **Typfehler**: Die Debug-Tasks starten zusätzlich `npm run typecheck:watch` (`tsc -b --watch`). Typfehler erscheinen
  laufend unter *Probleme*, nicht erst beim Produktiv-Build. Vite selbst prüft keine Typen.
- **Backend**: `dotnet watch` spielt Änderungen per Hot Reload ein oder startet neu. In beiden Fällen bekommen die Browser das
  über `/api/events` mit (Hot Reload: der Server trennt die Live-Verbindungen; Neustart: die Verbindung bricht ab) und
  laden ihre Daten nach etwa 1 s mit dem neuen Code. Statistikseiten laden dabei ohne den Hinweis „anderes Gerät“ neu.
- Solange das Backend nicht läuft, antwortet `/api` über Vite mit einer 503 und einer lesbaren Meldung. Das Vite-Terminal
  zeigt dann einen kurzen Hinweis statt eines Stacktraces pro Anfrage. Für Breakpoints im C#-Code wird die
C#-Erweiterung (`ms-dotnettools.csharp`) benötigt; sie ist nicht Voraussetzung.

Weitere Tasks: `frontend: build (dist)`, `prod: publish (Release)`, `test: Backend`, `netzwerk: Firewall freigeben (Admin)`.

### API-Typen aus dem Server

Die TypeScript-Typen der API schreibt niemand von Hand: Der Server beschreibt seine Endpunkte und DTOs als OpenAPI-Dokument
(`/openapi/v1.json`, nur im Debug-Modus; XML-Kommentare der DTOs als Beschreibungen), daraus erzeugt
[openapi-typesafe](https://github.com/openapi-typesafe/openapi-typesafe) `src/bowling.client/src/lib/api-schema.d.ts`.
`api.ts` ruft die API über `openapi-typesafe-fetch` auf, sodass der Compiler Pfade, Query-Parameter, Bodies und Antworten
prüft. `types.ts` gibt den erzeugten Typen die Namen, die der Client verwendet.

- Nach einer Änderung an Endpunkten oder DTOs in `src/bowling.client` **`npm run api:typen`** ausführen und
  `openapi.json` sowie `src/lib/api-schema.d.ts` mit einchecken. Das Skript (`scripts/api-typen.mjs`) holt das Dokument
  über den Backend-Test `OpenApiDocumentTests` (ohne laufenden Server) und erzeugt daraus die Typen.
- Vergessen fällt in der CI auf: `OpenApiDocumentTests` vergleicht `openapi.json` mit dem Server (Job „Backend (xUnit)“),
  `npm run api:pruefen` die Typen mit `openapi.json` (Job „Frontend (Vitest)“).
- openapi-typesafe ist der gepflegte Nachfolger von openapi-typescript und openapi-fetch (beide seit September 2026 ohne
  Updates) und braucht anders als diese nicht die alte Compiler-API, die es in TypeScript 7 nicht mehr gibt. Beide
  Pakete sind auf eine feste Version gesetzt, solange es nur Release-Kandidaten (1.0.0-rc) gibt. Beim Anheben
  `npm run api:typen` ausführen und den Diff von `api-schema.d.ts` ansehen.

### Claude Code: Sprachserver für TypeScript und C#

Das Repo bringt zwei Plugins für Claude Code mit (`.claude/plugins`, eingetragen in `.claude/settings.json`). Damit
findet Claude Definitionen und Verweise genau, statt per Textsuche, und sieht Typ- und Compilerfehler direkt nach jeder
Änderung.

- `typescript-7-lsp` startet den Sprachserver von TypeScript 7 (`tsc --lsp --stdio`) aus `src/bowling.client/node_modules`.
  Das offizielle Plugin `typescript-lsp` passt nicht: Es braucht `tsserver.js`, das es in TypeScript 7 nicht mehr gibt.
  Voraussetzung: `node scripts/einrichten.mjs` (installiert die npm-Pakete).
- `csharp-lsp` startet [csharp-ls](https://github.com/razzmatazz/csharp-language-server) als lokales dotnet-Tool mit
  fester Version aus `.config/dotnet-tools.json` und lädt `Bowling.slnx` (Server und Tests). Das offizielle Plugin
  `csharp-lsp` bräuchte `csharp-ls` global installiert. Das Laden der Solution dauert beim Start einige Sekunden.
  Bereitgestellt wird das Tool von selbst: Ein SessionStart-Hook (`.claude/hooks/dotnet-tools.mjs`) führt zu Beginn
  jeder Sitzung `dotnet tool restore` aus (unter einer Sekunde, wenn alles da ist). Bei Erfolg bleibt er still; schlägt
  er fehl (offline, kein .NET SDK), erfährt Claude, dass der C#-Sprachserver fehlt, und die Sitzung startet trotzdem.
- Wer das Repo in Claude Code öffnet und dem Ordner vertraut, wird gefragt, ob die Plugins installiert werden sollen.
  Von Hand: `claude plugin install typescript-7-lsp@bowling --scope project` (ebenso `csharp-lsp@bowling`). Meldet das
  „hasn't been added“, einmal eine Sitzung im Repo starten (oder `CLAUDE_CODE_SYNC_PLUGIN_INSTALL=1 claude -p /usage`),
  dann erneut installieren.
- Nach Änderungen an einem Plugin dessen `version` in `.claude-plugin/plugin.json` anheben: Claude Code legt Plugins je
  Version in einem Cache ab (`~/.claude/plugins/cache/bowling/<plugin>/<version>`), ohne neue Version bliebe bei anderen
  die alte Kopie. Prüfen: `claude plugin validate .claude/plugins`, übernehmen: `claude plugin marketplace update bowling`.
  `node scripts/claude-pruefen.mjs` prüft Hooks, Plugins und Skripte samt der Version (in der CI im Job „Lint (oxlint)“).
- Lint-Warnungen kennt der Sprachserver nicht. Dafür steht in `.claude/settings.json` ein Hook: Nach jeder Änderung von
  Claude an einer Datei unter `src/bowling.client` läuft Oxlint auf diese eine Datei (`.claude/hooks/oxlint-datei.mjs`,
  dieselben Regeln wie `npm run lint`). Funde bekommt Claude sofort zurück. Ansehen lässt er sich in Claude Code über
  `/hooks`. Wer ihn für sich nicht will, setzt `"disableAllHooks": true` in `.claude/settings.local.json` (schaltet alle
  Hooks ab).
- Ein zweiter SessionStart-Hook (`.claude/hooks/werkzeuge-pruefen.mjs`) meldet, wenn `src/bowling.client/node_modules`
  fehlt (dann laufen TypeScript-Sprachserver und Oxlint-Hook nicht), nicht zu `package-lock.json` passt (nach einem
  Pull: alte Versionen von TypeScript oder Oxlint) oder Graphify fehlt (siehe unten). Abhilfe jeweils
  `/werkzeuge-aktualisieren` bzw. `node scripts/einrichten.mjs`. Ist alles da, bleibt er still.
- Weitere Hilfen für Claude: eine Landkarte des Projekts in `CLAUDE.md`, Checklisten als Skills in `.claude/skills`
  (`neue-seite`, `neuer-endpunkt`; `werkzeuge-aktualisieren` nur per Aufruf) und Freigaben für Prüfbefehle (`npm run pruefen`, `dotnet test`, `git diff` …) in
  `.claude/settings.json`, damit sie ohne Rückfrage laufen.

**GitHub Actions** prüft bei jedem Push auf `main` und bei Pull Requests: „Tests“ (xUnit, Vitest), „Barrierefreiheit“
(axe auf allen Seiten), „Build“ (`npm run lint` mit Warnungen als Fehler, `dotnet publish -c Release`, Abgleich von Regelsatz und Jobnamen)
und „Handbuch“ (siehe [Anwenderhandbuch](#anwenderhandbuch)).
Diese sieben Jobs sind Pflichtprüfungen des Regelsatzes „main schützen“ (`.github/rulesets/main.json`): Änderungen an
`main` nur per Pull Request mit grüner CI, kein Force-Push; Admins dürfen umgehen. Nach Änderungen an der Datei oder
an Jobnamen `scripts/regelsatz-anwenden.ps1` ausführen (`-Pruefen` vergleicht nur). Der Job „Regelsatz (Jobnamen)“
(`scripts/regelsatz-pruefen.mjs`) prüft, dass Datei und Jobnamen übereinstimmen und auf GitHub derselbe Regelsatz gilt.
Neue Versionen der Abhängigkeiten schlägt Dependabot vor, siehe [Abhängigkeiten aktuell halten](#abhängigkeiten-aktuell-halten).

### Claude Code: Code-Graph (Graphify)

Freiwillig: [Graphify](https://github.com/Graphify-Labs/graphify) baut aus dem Code einen Graphen (Aufrufe, Verweise,
Importe; lokal per Tree-sitter, ohne Sprachmodell, ohne API-Schlüssel). Damit findet Claude die Folgen einer Änderung
über Dateien und Tests hinweg, was die Sprachserver nur Schritt für Schritt können. Ohne Graphify arbeitet Claude wie
bisher mit Sprachserver und Textsuche.

- Installieren (kein eigenes Python nötig, uv lädt es selbst): unter Windows `winget install astral-sh.uv`, unter Linux
  und macOS `curl -LsSf https://astral.sh/uv/install.sh | sh`; danach in einem neuen Terminal
  `node scripts/einrichten.mjs --graphify`. Die Version steht nur in `scripts/graph.mjs` (`GRAPHIFY_VERSION`, dort auch
  der Befehl für uv). Ist Graphify installiert, hebt `node scripts/einrichten.mjs` es auf diese Version an. Python 3.13
  steht fest, weil es für neuere Versionen teils noch keine fertigen Pakete von tree-sitter gibt.
- Aufruf: `node scripts/graph.mjs <befehl>`, z. B. `affected "BowlingScorer.Score"`, `callers formatNumber`,
  `importers src/bowling.client/src/lib/api.ts`, `god-nodes`. Das Skript baut den Graphen beim ersten Mal (wenige
  Sekunden) und aktualisiert ihn, sobald sich Dateien geändert haben. Was nicht hinein soll: `.graphifyignore`.
- `graphify-out/` wird nicht eingecheckt (`.gitignore`): Es ist in Sekunden neu gebaut, ändert sich mit jedem Commit
  und enthält absolute Pfade und Zeitstempel. Nicht `graphify claude install` ausführen: Das schreibt eigene Hooks mit
  absoluten Pfaden in `.claude/settings.json` und lenkt pauschal zum Graphen statt zum Sprachserver.
- Fehlt Graphify, weist der SessionStart-Hook höchstens einmal pro Woche darauf hin (abschalten:
  Umgebungsvariable `BOWLING_GRAPHIFY_HINWEIS=aus`).
- Ein weiterer Hook (`.claude/hooks/suche-lenken.mjs`) gibt Claude nach einer Textsuche nach einem Bezeichner
  (`formatNumber`, `BowlingScorer.Score`) einen Hinweis auf Sprachserver und Code-Graph, höchstens dreimal pro Sitzung.

## Abhängigkeiten aktuell halten

Backend (NuGet), Frontend (npm), dotnet-Tools, .NET SDK und GitHub Actions halten sich weitgehend selbst aktuell:

- **Dependabot** (`.github/dependabot.yml`) schlägt montags neue Versionen als Pull Request vor, nicht aber für das
  .NET SDK in `global.json` (nur Mindestversion; SDK-Patches: `/werkzeuge-aktualisieren system`, die CI nimmt das
  neueste 11.0.x): Patch- und
  Minor-Updates gesammelt je Bereich, Major-Updates je Paket einzeln. Neue Versionen erst nach einer Wartezeit
  (Patch 3, Minor 7, Major 14 Tage): Manipulierte Pakete fallen meist in den ersten Tagen auf.
- **Sicherheitsupdates** kommen ohne Wartezeit sofort als Pull Request (Repo-Einstellungen: Dependabot alerts und
  security updates). Secret Scanning mit Push Protection weist Pushes mit Schlüsseln oder Passwörtern ab.
- **Automatisch gemergt** werden Patch- und Minor-Updates, sobald alle Pflichtprüfungen grün sind
  (`.github/workflows/dependabot-automerge.yml`): Tests, Barrierefreiheit auf allen Seiten, Build, Handbuch. Schlägt
  eine fehl, bleibt der Pull Request offen. **Von Hand** (ansehen, mergen): Major-Updates und `openapi-typesafe`
  (Diff von `api-schema.d.ts` prüfen, siehe [API-Typen](#api-typen-aus-dem-server)). Sie bekommen das Label
  „von Hand prüfen“, werden dem Besitzer des Repos zugewiesen (Benachrichtigung von GitHub) und erhalten einen
  Kommentar mit dem Vorgehen. `/werkzeuge-aktualisieren` listet sie in Claude Code auf, ebenso Updates, deren
  Prüfungen fehlgeschlagen sind. Solche Merges starten auf
  `main` selbst keine Workflows; deshalb laufen Tests, Build und Barrierefreiheit zusätzlich dienstags früh auf `main`.
  Schlägt das fehl, kommt die übliche Mail von GitHub.
- **Lockfiles mit Prüfsummen:** `src/bowling.client/package-lock.json` und `packages.lock.json` je .NET-Projekt
  (`Directory.Build.props`). Die CI installiert genau diesen Stand (`npm ci`, Umgebungsvariable `RestoreLockedMode`)
  und scheitert, wenn Projekt und Lockfile auseinanderlaufen. Wer ein Paket hinzufügt oder anhebt, checkt das geänderte
  Lockfile mit ein (entsteht beim nächsten `dotnet build` bzw. `npm install`).
- **npm:** `src/bowling.client/.npmrc` schaltet Installationsskripte von Paketen ab (`ignore-scripts`), der Job
  „Lint (oxlint)“ prüft die Signaturen der Pakete (`npm audit signatures`).
- Den eigenen Klon zieht danach der nächste `git pull` von selbst nach (Git-Hooks, siehe [Erste Schritte](#erste-schritte)).
  Wartende Major-Updates und Updates für Node, .NET SDK und Claude Code zeigt `/werkzeuge-aktualisieren`.

## Anwenderhandbuch

Das Handbuch für Anwender steht als Markdown in [`docs/handbuch`](docs/handbuch) und wird im GitHub-Wiki
veröffentlicht. So bleibt es beim Stand der App:

- **Im selben Commit:** Wer Oberfläche oder Auswertung ändert (`src/bowling.client/src`, `src/Bowling.Server/Domain`),
  passt die betroffenen Seiten an. Der Pflicht-Job „Handbuch“ (`scripts/handbuch-pruefen.mjs`) schlägt sonst fehl.
  Ändert sich für Anwender nichts, genügt in der Commit-Nachricht die Zeile `Handbuch: unverändert`. Lokal prüfen:
  `node scripts/handbuch-pruefen.mjs` (vergleicht mit `origin/main`, auch nicht committete Änderungen).
- **Bilder entstehen neu:** `npm run handbuch:bilder` (in `src/bowling.client`) fotografiert die App mit den Demodaten
  (Playwright, `e2e/handbuch.e2e.ts`) nach `docs/handbuch/bilder` (nicht eingecheckt). Der Test verlangt ein Bild je
  Route und Statistik-Reiter und prüft, dass Bild- und Seitenverweise im Handbuch stimmen. In der CI liegen Seiten
  und Bilder als Artefakt „handbuch“ am Lauf.
- **Wiki:** Nach jedem erfolgreichen Lauf von „Handbuch“ auf `main` überträgt der Workflow „Wiki“
  (`scripts/wiki-veroeffentlichen.mjs`) Seiten und Bilder ins Wiki und ersetzt dessen Inhalt. Im Wiki selbst nichts
  bearbeiten. Ganz am Anfang muss es das Wiki schon geben: einmal im Browser die erste Seite anlegen.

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
`BOWLING_API_PORT` / `BOWLING_DEV_PORT` für Vite. Die Debug-Starts setzen `Network__Port=5081` und
`BOWLING_API_PORT=5081`, damit sie neben der Produktiv-Instanz auf 5080 laufen können.

## Build-Integration React → wwwroot

- `npm run build` (in `src/bowling.client`) schreibt nach `src/bowling.client/dist` (`build.outDir`), bewusst nicht in das
  Backend-Projekt: `dotnet watch` beobachtet dort jeden Ordner, und ein Build ließ das laufende Debug-Backend abstürzen.
- `dotnet build/publish -c Release` führt den Build automatisch aus (Target `BuildSpa` im `.csproj`, abschaltbar mit
  `-p:SkipSpaBuild=true`). `dotnet publish` legt `dist` dann als `wwwroot` in den Publish-Ordner (Target `PublishSpa`).
- Im Debug-Modus gibt es kein `wwwroot`; Aufrufe von Seiten auf dem Backend-Port (5081) leiten auf den Vite-Dev-Server um.
- Starten lässt sich die Produktivfassung nur aus dem Publish-Ordner (Task bzw. F5 „Bowling: Produktiv“); ein eigenes
  Startprofil dafür gibt es nicht. `launchSettings.json` enthält nur das Profil `Debug`.

## Daten

SQLite: Debug → `src/Bowling.Server/App_Data/bowling.dev.db`, Produktiv (Task und F5) → `data/bowling.db` im Repository-Ordner (per `.gitignore` ausgeschlossen)
(einstellbar über `Database:Path`). Das Schema entsteht beim Start aus den EF-Core-Migrationen in
`src/Bowling.Server/Data/Migrations` (noch nicht angewendete laufen automatisch). Ältere Datenbanken, die noch ohne
Migrationen angelegt wurden, übernimmt der Server beim ersten Start von selbst.

### Datenmodell ändern (Migrationen)

Jede Änderung am Datenmodell (`BowlingDbContext`, Entitäten) braucht eine Migration. Das Werkzeug `dotnet-ef` steht
im Tool-Manifest (`.config/dotnet-tools.json`, bereitgestellt von `node scripts/einrichten.mjs`):

```sh
dotnet ef migrations add <Name> --project src/Bowling.Server --output-dir Data/Migrations
```

Läuft gerade ein Debug-Server, sperrt er `bin/Debug`: dann mit `--configuration Release` (und Umgebungsvariable
`SkipSpaBuild=true`, sonst baut Release auch das Frontend). Der Test `SchemaMigrationTests` schlägt fehl, wenn das
Modell von der letzten Migration abweicht.

### Demodaten

Mit `Database:SeedDemoData=true` füllt der Server beim Start eine **leere** Datenbank mit Testdaten
(`Data/DemoDataSeeder.cs`): 3 Teams, 11 Spieler (2 ohne Team) mit unterschiedlicher Stärke, Konstanz und
Formkurve sowie zweieinhalb Jahre wöchentlicher Spielabende mit 1–3 Spielen (drei Kalenderjahre, damit Jahresauswahl und
Monatsschnitt zu sehen sind; Tim hört nach gut der Hälfte auf, Lena kommt später dazu). Laufende Spiele: am letzten Abend zwei zugleich auf zwei Bahnen,
dazu ein vergessenes Spiel 15 Wochen davor (nicht auf der ersten Seite der Spieleliste).
Die Würfe werden einzeln nach den Regeln erzeugt und mit dem `BowlingScorer` ausgewertet. Gleicher Startwert
ergibt dieselben Daten. Enthält die Datenbank schon Spieler, Teams oder Spiele, passiert nichts.

- VS Code: Task **Bowling: Demodaten starten** (oder F5-Konfiguration **Bowling: Demodaten (Backend + Frontend)**) – eigene Datenbank `App_Data/bowling.demo.db`,
  die Entwicklungsdaten bleiben unberührt. Neu würfeln: Task **demo: Demodatenbank löschen**, dann neu starten.
- Kommandozeile:
  `dotnet run --project src/Bowling.Server -- --Database:Path=App_Data/bowling.demo.db --Database:SeedDemoData=true`
- Im Code/Test: `await DemoDataSeeder.SeedAsync(db, new DemoDataOptions(Seed: 1, Weeks: 12));`

**Massendaten** (`Database:DemoDataSize=large`, Standard `small`): zum Ausprobieren, wie sich die Oberfläche mit sehr vielen
Daten bedienen lässt – 25 Teams, rund 200 Spieler, die im Lauf der Jahre dazukommen und wieder aufhören, und zehn Jahre
wöchentlicher Spielabende auf bis zu fünf Bahnen parallel (knapp 9.000 Spiele). Das Anlegen dauert einige Sekunden.

- VS Code: Task **Bowling: Massendaten starten** (F5: **Bowling: Massendaten (Backend + Frontend)**) – Datenbank
  `App_Data/bowling.large.db`, neu anlegen mit **demo: Massendatenbank löschen**.
- Kommandozeile: wie oben, zusätzlich `--Database:DemoDataSize=large` und eine eigene `Database:Path`.
- Ab 16 Einträgen bekommen Spielerlisten ein Suchfeld und zeigen zunächst nur eine Auswahl; lange Tabellen und
  Diagramme sind ebenso begrenzt („Alle … anzeigen“). Bei kleinen Daten sieht alles aus wie bisher.

**Belastungsprobe** (`Database:DemoDataSize=huge`): 20 Jahre, gut 400 Spieler in 50 Teams (rund 30.000 Spiele,
175.000 Ergebnisse). Zeigt, wo die Oberfläche bei Zeitraum „Alles“ an Grenzen stößt; nicht Teil der Browsertests.
VS Code: Task **Bowling: Belastungsprobe starten** (F5: **Bowling: Belastungsprobe (Backend + Frontend)**) – Datenbank
`App_Data/bowling.huge.db`, neu anlegen mit **demo: Belastungsdatenbank löschen**. Kommandozeile wie bei den
Massendaten mit `--Database:DemoDataSize=huge` und eigener `Database:Path`.
Stand der Messung (Dezember 2026, Zeitraum „Alles“, Handy-Simulation: CPU vierfach gedrosselt, 20 Mbit/s): Die Historie
ist komprimiert 0,7 MB groß (unkomprimiert 3 MB): Der Server schickt Datum je Spiel und Namen je Spieler nur einmal je
Seite, der Client (`expandHistoryPage` in `api.ts`) macht daraus wieder einzelne Ergebnisse.

| | langsamste Seite | längste Blockade | Spieler, Teams, Spiele |
|---|---|---|---|
| Produktivbetrieb (`dotnet publish`) | rund 2,2 s (Spielerseite), Statistik-Reiter 1,1–2 s (am langsamsten **Übersicht**) | 0,5 s (Spielerseite) | unter 2 s |

Ohne Drosselung ist jede Seite nach höchstens 1,4 s fertig (der erste Aufruf nach dem Serverstart nach bis zu 2,5 s).
Über mehrere Jahre lädt der Client die Historie in Teilen aus aufeinanderfolgenden Monaten mit zusammen höchstens einer
Seite Spielen (laut Monatsübersicht), vier Teile gleichzeitig (`historyCache.ts`); so wartet kein Teil auf eine
Folgeseite. Die Statistik der Spieler (Reiter **Übersicht**) und Teams (Reiter **Teams**) hält der Server je Zeitraum
vor (`Data/PlayerStatsCache.cs`, `Data/TeamStatsCache.cs`): über 20 Jahre rund 0,25 s, wiederholt unter 0,04 s. Das
Rekordbuch hält der Server vor, bis sich Spiele oder Spieler ändern (`Data/RecordBookCache.cs`): Den vom Zeitraum
unabhängigen Teil (Meilensteine, Übersicht je Spieler) rechnet er beim Start im Hintergrund und nach einer Änderung
einmal neu (rund 1 s), jeder Zeitraum daraus nur noch seine Bestenlisten (unter 0,15 s, wiederholt unter 0,05 s).
Ebenso hält er die Frame-Statistik (Reiter **Frames** und **Profil**) je Zeitraum vor (`Data/FrameStatsCache.cs`):
Sie wertet jeden Wurf aus, über 20 Jahre 0,5–0,9 s, wiederholt unter 0,02 s.
Im Vite-Dev-Server ist alles deutlich langsamer: Allein der Entwicklungsmodus von React kostet gut die Hälfte der
Rechenzeit.

## API (Auszug)

`GET /api/info` · `GET|POST /api/players` · `PUT|DELETE /api/players/{id}` ·
`GET|POST /api/games` (`?playerId=`) · `GET|PUT|DELETE /api/games/{id}` · `GET|POST /api/teams` ·
`GET /api/stats` · `GET /api/stats/history` · `GET /api/stats/frames` · `GET /api/stats/teams` ·
`GET /api/events`

Ein Spiel wird als Liste der umgeworfenen Pins pro Wurf gespeichert, z. B. `[10, 7, 3, 9, 0]`;
Punkte, Strikes und Spares berechnet der Server (`Domain/BowlingScorer.cs`).

### Live-Updates und gleichzeitiges Bearbeiten

Mehrere Geräte können dasselbe Spiel offen haben, z. B. eines zum Erfassen und weitere zum Mitverfolgen.

- **Ereignisstrom** `GET /api/events` (Server-Sent Events, `Live/`): zuerst `ready`, dann je Änderung an Spielen,
  Spielern oder Teams ein `change` (`entity`, `action`, `id`, `updatedAtUtc`, `origin`, `affectsResults`), bei Ruhe
  alle 20 s ein `ping`. `origin` ist die Tab-Kennung aus dem Header `X-Client-Id` der auslösenden Anfrage. So
  erkennt ein Tab seine eigenen Änderungen. `affectsResults` ist nur gesetzt, wenn sich Auswertungen ändern
  (abgeschlossene Ergebnisse, Namen, Teams), nicht bei einem weiteren Wurf in einem laufenden Spiel.
- **Konfliktprüfung:** `PUT /api/games/{id}` mit `expectedUpdatedAtUtc` (Stand, auf dem die Änderung beruht)
  antwortet mit **409** und dem aktuellen Spiel, wenn es inzwischen anderweitig geändert wurde. Ohne Angabe wird nicht
  geprüft. `UpdatedAtUtc` ist zusätzlich Concurrency-Token, gleichzeitige Änderungen überschreiben sich also nie.
- **Oberfläche:**
  - Der Spiel-Editor speichert bestehende Spiele automatisch und übernimmt Änderungen anderer Geräte. Hat er selbst
    ungespeicherte Änderungen, fragt er nach.
  - Spieleliste und Spielerliste aktualisieren sich live.
  - Statistik und Spielerseite zeigen bei neuen Ergebnissen einen Hinweis „Aktualisieren“; der Tab „Abende“ lädt
    selbst neu.
  - Der Footer zeigt den Verbindungsstatus (Live / Verbinde … / Offline). Nach einer Unterbrechung wird alles neu
    geladen.

### Statistik-Definitionen

Wo es eine übliche bzw. offizielle Definition gibt (USBC/PBA), folgt die App ihr:

- **Strike-Quote** = Strikes ÷ Strike-Chancen. Eine Strike-Chance ist jeder Wurf auf ein volles Pin-Bild,
  also auch die Bonuswürfe im 10. Frame (perfektes Spiel = 12 von 12).
- **Spare-Quote** = Spares ÷ Spare-Chancen. Eine Spare-Chance ist jeder Wurf auf Restpins, im 10. Frame auch
  der 3. Wurf nach Strike + Restwurf (z. B. `X 7 /`).
- **Handicap** = (Basis − Schnitt) × Prozentsatz; Nachkommastellen werden beim Schnitt und beim Ergebnis
  abgeschnitten, nicht gerundet. Grundlage ist der Schnitt vor dem jeweiligen Abend.
- **Serie** = Summe der ersten drei Spiele eines Spielers an einem Abend.
