# Hinweise für Claude

## Landkarte

Vereins-App für Bowling-Ergebnisse: ASP.NET Core (Minimal API, EF Core, SQLite) und React 19 (Vite, TypeScript 7).
Fachbegriffe und Statistik-Definitionen stehen in `docs/handbuch/Begriffe.md`.

- **Server** `src/Bowling.Server`: `Program.cs` verdrahtet alles. `Endpoints/` je Bereich (`Game…`, `Player…`, `Team…`,
  `StatsEndpoints.cs`), DTOs in `Contracts.cs`, Zeitraum-Filter in `StatsFilter.cs`. `Domain/` rechnet ohne Datenbank:
  `BowlingScorer` (Würfe → Frames/Punkte), `FrameStatistics`, `RecordBook` (Rekorde, Meilensteine). `Data/`:
  `BowlingDbContext` (Player, Team, Game, GameEntry = Spielzettel), `Migrations/` (EF Core) und `*Cache`
  (Auswertungen je Zeitraum, ungültig per `DataVersion`). `Live/ChangeFeed` meldet Änderungen über `/api/events`
  (Server-Sent Events).
- **Vertrag** Server → `npm run api:typen` → `src/lib/api-schema.d.ts` → `types.ts` (Namen) → `api.ts` (`api.*`,
  einziger Weg zum Server; `changing()` meldet eigene Änderungen, die Auswertungen betreffen, damit Ansichten neu laden).
- **Client** `src/bowling.client/src`: `App.tsx` wählt die Seite nach `lib/router.ts` (`Route`, `STATS_PATHS`).
  `pages/` je Route, `StatsPage.tsx` mit einem Reiter je `StatsTab` (Komponenten in `components/`). `lib/` hält
  reine, getestete Logik (`*.test.ts` daneben): Server liefert Spieler-, Frame-, Team-Statistik und Rekorde
  (`/api/stats*`); Abende, Anwesenheit, Handicap, Duelle, Profil und Verteilung rechnet der Client aus der Historie
  (`/api/stats/history`, `useScoreHistory`, `historyCache`). Live-Updates: `lib/liveUpdates.ts`.
- **Namen** im Code englisch, Oberfläche und Doku deutsch: Abend = evening, Anwesenheit = attendance, Duelle =
  headToHead, Rekorde = records/RecordBook, Zeitraum = range (`?zeitraum=`), Spielzettel = GameEntry.
- **Tests**: `tests/Bowling.Server.Tests` (xUnit), Vitest neben dem Code, Playwright in `src/bowling.client/e2e`.
  Demodaten: README „Daten“.

## Prüfen

- Client: `npm run pruefen` in `src/bowling.client` (Typen, Oxlint, Vitest; etwa 5 s). Server: `dotnet test
  tests/Bowling.Server.Tests` (etwa 15 s). Beides vor jedem Commit, der Code ändert. `npm run test:a11y` siehe unten.
- Für wiederkehrende Abläufe gibt es Skills in `.claude/skills`: `neue-seite` (Route oder Statistik-Reiter) und
  `neuer-endpunkt` (Endpunkt oder DTO). Sie vor solchen Änderungen laden. `/werkzeuge-aktualisieren` ruft nur der
  Mensch auf (Wartungsblick etwa wöchentlich; nach einem Pull ziehen die Git-Hooks die Werkzeuge selbst nach).

## Abhängigkeiten

- Pakete hinzufügen oder anheben: Lockfile mit committen (`package-lock.json`, `packages.lock.json` je .NET-Projekt).
  Die CI restauriert im Locked Mode und scheitert sonst. Kein `npm install --ignore-scripts=false`: `.npmrc` schaltet
  Installationsskripte bewusst ab. Ablauf mit Dependabot und Auto-Merge: README „Abhängigkeiten aktuell halten“.

## Datenbank (Migrationen)

- Jede Änderung am Datenmodell kommt als EF-Core-Migration nach `src/Bowling.Server/Data/Migrations` (Befehl und
  Performance-Regeln: Skill `neuer-endpunkt`, Schritt 5). `EnsureSchemaAsync` nicht erweitern: Es übernimmt nur alte
  Datenbanken von vor den Migrationen. `SchemaMigrationTests` prüft, dass Modell und Migrationen übereinstimmen.

## Code verstehen (LSP, Code-Graph, Grep)

- Welches Werkzeug wofür:
  - **LSP-Werkzeug**: Definition, Verweise, Typ, Aufrufer eines bekannten Symbols (`workspaceSymbol`,
    `findReferences`, `hover`, `incomingCalls`). Genauer als alles andere, endet aber an der Sprachgrenze.
  - **Code-Graph** `node scripts/graph.mjs <befehl>` (Graphify, freiwillig installiert): Folgen einer Änderung über
    Dateien und Tests hinweg (`affected X`, `tests X`, `importers DATEI`), Einstieg in einen Bereich (`explain X`,
    `god-nodes`), Importzyklen (`cycles`). Hält den Graphen selbst aktuell (nur Code, kein LLM). Mit Bezeichnern fragen,
    nicht mit Sätzen: `query` sucht nur Wörter. Gleichnamiges in C# und TS als `DATEI::Symbol`. Zwischen Server und
    Client gibt es im Graphen keine Kante: DTOs heißen in `Contracts.cs` und `api-schema.d.ts` gleich. Meldet der
    SessionStart-Hook, dass Graphify fehlt, LSP und Grep nehmen.
  - **Grep**: wörtlicher Text (deutsche Beschriftungen, CSS-Variablen, Handbuch, Konfiguration). Sucht Grep nach einem
    Bezeichner, meldet ein Hook (`.claude/hooks/suche-lenken.mjs`) danach die besseren Wege.
- Für TypeScript läuft der Sprachserver von TypeScript 7 über das Plugin im Repo (`.claude/plugins/typescript-7-lsp`,
  README „Claude Code: Sprachserver für TypeScript“). Definitionen, Verweise und Typen über das LSP-Werkzeug
  nachschlagen statt per Grep, und Typen aus `api-schema.d.ts` per Hover statt die Datei zu lesen.
- Der Sprachserver meldet nur Typfehler, keine Lint-Warnungen. Die meldet ein Hook (`.claude/hooks/oxlint-datei.mjs`):
  Nach jedem Edit/Write an einer Datei des Clients läuft Oxlint auf diese Datei. Gemeldete Funde sofort beheben. Vor
  dem Abschluss `npm run pruefen` (erfasst auch Dateien, die per Bash entstehen).
- Für C# läuft `csharp-ls` über das Plugin `.claude/plugins/csharp-lsp` (lokales dotnet-Tool; ein SessionStart-Hook,
  `.claude/hooks/dotnet-tools.mjs`, führt `dotnet tool restore` aus).
  Auch dort Definitionen, Verweise und Typen über das LSP-Werkzeug statt per Grep. Kommt kurz nach dem Start nichts
  zurück, lädt die Solution noch: erneut fragen. Vor dem Commit trotzdem `dotnet test`.
- Fehlen `src/bowling.client/node_modules` (TS-Sprachserver, Oxlint-Hook) oder Graphify oder sind die npm-Pakete
  veraltet, sagt das der SessionStart-Hook `.claude/hooks/werkzeuge-pruefen.mjs`. Abhilfe ist immer
  der Befehl `/werkzeuge-aktualisieren` (Skill, ruft `node scripts/einrichten.mjs` auf; README „Erste Schritte“, dort
  auch, wo welche Werkzeug-Version steht). Den Menschen bitten, ihn aufzurufen. Nie selbst `npm ci` oder `npm install`
  im Client, solange Sprachserver laufen: Unter Windows bliebe `node_modules` halb gelöscht zurück; das Skript stellt es
  stattdessen nach `.node_modules-alt` beiseite. Normalerweise passiert das von selbst: Die Git-Hooks in `.githooks`
  (`scripts/nach-git.mjs`) rufen das Skript nach Pull, Rebase und Branchwechsel auf, wenn sich Versionen ändern. Ihre
  Ausgabe (`[bowling] …`) nach einem `git pull` oder `git checkout` lesen und Fehler melden.
- Ändert sich etwas unter `.claude/plugins/<plugin>/`, im selben Commit `version` in dessen `.claude-plugin/plugin.json`
  anheben (sonst behalten andere die alte Kopie im Plugin-Cache). `node scripts/claude-pruefen.mjs` prüft das samt
  Hooks und Skripten (CI: Job „Lint (oxlint)“). `graphify-out/` ist lokal und nie einzuchecken; `graphify` nicht direkt
  aufrufen (schreibt ins aktuelle Verzeichnis) und nicht `graphify claude install` ausführen (schreibt eigene Hooks mit
  absoluten Pfaden), sondern `scripts/graph.mjs`.

## Barrierefreiheit (WCAG 2.2 AA)

- Die Oberfläche muss WCAG 2.2 AA erfüllen. Geprüft wird das mit `npm run test:a11y` in `src/bowling.client`
  (Playwright + axe-core, Desktop und Handy, jede Seite hell und dunkel). Zwei Datensätze mit je eigenem Backend und
  Vite (`e2e/servers.ts`): kleine Demodaten auf 5091/5183 und Massendaten auf 5092/5184. Varianten mit `only: 'large'`
  laufen nur gegen die Massendaten. Zusätzlich prüft der Test, dass keine Seite breiter als das Fenster ist (Reflow).
- Jede Seite steht in `src/bowling.client/e2e/accessibility.e2e.ts` in `pages`. Der Typ verlangt einen Eintrag je
  Route aus `src/lib/router.ts`: Eine neue Route dort zuerst hier eintragen. Neue Statistik-Reiter kommen über
  `STATS_PATHS` von selbst hinzu. Eine neue Variante einer bestehenden Route (anderer Zustand, Dialog) zusätzlich
  in die Liste der Route aufnehmen.
- Breite Tabellen in `ScrollTable` (src/components) packen, nicht in ein eigenes `div.table-wrap`: Sie wird
  fokussierbar, sobald sie scrollt, damit sie sich auch per Tastatur scrollen lässt.
- Nach Änderungen an Oberfläche oder Farben `npm run test:a11y` ausführen. Verstöße in der App beheben, Regeln im
  Test nicht abschalten.

## Anwenderhandbuch (docs/handbuch → GitHub-Wiki)

- `docs/handbuch/*.md` ist das Handbuch für Anwender (Vereinsmitglieder, keine Entwickler), Anrede
  („ihr“), Beschriftungen der Oberfläche **fett** und wörtlich wie in der App. Das Wiki ist nur eine Kopie: Der Workflow
  „Wiki“ überträgt das Handbuch nach jedem erfolgreichen Lauf von „Handbuch“ auf main. Nie im Wiki direkt bearbeiten.
- Jede Änderung, die Anwender sehen oder die anders rechnet (Seiten, Beschriftungen, Abläufe, Statistik-Definitionen,
  Meilensteine), passt im selben Commit die betroffenen Handbuchseiten an. Der Job „Handbuch“
  (`scripts/handbuch-pruefen.mjs`) schlägt fehl, wenn sich `src/bowling.client/src` oder `src/Bowling.Server/Domain`
  ändern, `docs/handbuch` aber nicht. Ändert sich für Anwender wirklich nichts (Umbau, Tests, Farbton), steht in der
  Commit-Nachricht eine eigene Zeile `Handbuch: unverändert`.
- Bildschirmfotos werden nicht eingecheckt: `npm run handbuch:bilder` (in `src/bowling.client`, Playwright aus den
  kleinen Demodaten) schreibt sie nach `docs/handbuch/bilder`. Welche es gibt, legt `e2e/handbuch.e2e.ts` fest. Der Typ
  verlangt dort Bilder je Route aus `router.ts` und je Statistik-Reiter: Eine neue Route oder ein neuer Reiter braucht
  dort ein Bild und im Handbuch einen Abschnitt, der es einbindet. Der Test prüft auch Seitenverweise und `_Sidebar.md`.
- Seiten verlinken einander als `Name.md` (im Wiki wird daraus `Name`), Bilder als `bilder/name.png`. Eine neue Seite
  gehört in `_Sidebar.md` und in den Typ `Seite` in `e2e/handbuch.e2e.ts`.

## API-Typen (OpenAPI → TypeScript)

- Typen der API nie von Hand in `types.ts` schreiben: Sie kommen aus `src/lib/api-schema.d.ts`, erzeugt aus dem
  OpenAPI-Dokument des Servers. `types.ts` vergibt nur die Namen im Client (und hält reine Client-Typen).
- Nach Änderungen an Endpunkten oder DTOs in `src/bowling.client` `npm run api:typen` ausführen und `openapi.json` und
  `api-schema.d.ts` mit committen. Beschreibungen der Felder als XML-Kommentare (`<param>`) an die C#-Records schreiben,
  nicht in `types.ts`.
- Neue Aufrufe in `api.ts` über `client.GET/POST/…` mit `send()`, nicht über eigenes `fetch`.
- `openapi-typesafe` und `openapi-typesafe-fetch` stehen auf fester, gleicher Version (Release-Kandidaten). Beim Anheben
  beide zusammen anheben, `npm run api:typen` ausführen und den Diff von `api-schema.d.ts` prüfen. Nicht zurück auf
  `openapi-typescript`/`openapi-fetch`: Die werden nicht mehr gepflegt und laufen nicht mit TypeScript 7.

## Farben

- Alle Farbwerte stehen in `src/bowling.client/src/lib/colors.ts`. Komponenten und CSS verwenden nur diese Tokens
  bzw. die CSS-Variablen; Transparenz per `color-mix(in srgb, var(--x) N%, transparent)`.
- Die Oberflächenfarben (`UI`) stehen zusätzlich im `:root`-Block von `index.css`; beide müssen gleich bleiben.
- Es gibt zwei Farbschemata (Hell/Dunkel, Wahl „System“ folgt dem Betriebssystem; `src/lib/theme.ts`). Jedes
  Token braucht einen Wert in `UI` und `UI_DARK` (dunkel: Block `:root[data-theme='dark']` in `index.css`), jede
  Diagrammfarbe einen in beiden `CHART_THEMES`. Diagramme holen ihre Farben über `useChartColors()` und nehmen sie in
  die Abhängigkeiten von `useMemo` auf, nicht als Konstante auf Modulebene.
- `navy`/`navy2` sind Flächen unter `onDark` (Kopfleiste, Hauptschaltflächen). Für Text, Links und kräftige Rahmen
  auf Karten `accent` nehmen: Im dunklen Schema wäre Navy darauf unsichtbar.
- `npm test` prüft mit `colors.test.ts` Kontraste in beiden Schemata (Text 4,5:1, Grafiken 3:1), den Gleichlauf mit `index.css` und
  dass sonst nirgends Farbwerte stehen. Eine neue Farbe für Text oder Diagramme dort in die passende Liste aufnehmen.

## GitHub: Schutz von main

- Der Regelsatz „main schützen“ steht in `.github/rulesets/main.json`: Pull Request, Pflichtprüfungen, kein
  Force-Push oder Löschen; Repo-Admins dürfen umgehen (direkte Pushes auf main gehen also weiter).
- Pflichtprüfungen sind die Jobnamen aus `.github/workflows/` (`name:` des Jobs). Einen Job umbenennen, hinzufügen
  oder entfernen heißt: `required_status_checks` in `main.json` anpassen und mit
  `scripts/regelsatz-anwenden.ps1` übertragen. Sonst wartet jeder Pull Request auf eine Prüfung, die nie kommt.
  Ausnahme nur für Jobs, die nichts prüfen (Auto-Merge für Dependabot): Zeile
  `# regelsatz: keine Pflichtprüfung – <Grund>` direkt über dem Job-Schlüssel.
- GitHub liest `main.json` nicht selbst. `scripts/regelsatz-anwenden.ps1 -Pruefen` zeigt, ob GitHub abweicht.
- `node scripts/regelsatz-pruefen.mjs` prüft, dass die Pflichtprüfungen genau den Jobs der Workflows entsprechen (in der
  CI als Job „Regelsatz (Jobnamen)“, dort mit `--github` auch gegen den Regelsatz auf GitHub). Vor dem Push ausführen,
  wenn sich Jobs oder `main.json` ändern. Nach einer Änderung an `main.json` erst übertragen, dann auf main pushen,
  sonst wird der Job auf main rot.
