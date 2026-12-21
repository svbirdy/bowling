---
name: werkzeuge-aktualisieren
description: Holt den neuesten Stand von main und bringt alle Werkzeuge darauf (dotnet-Tools mit C#-Sprachserver, npm-Pakete mit TypeScript-Sprachserver und Oxlint, Chromium für Playwright, Graphify, Plugins für Claude Code). Aufruf /werkzeuge-aktualisieren, mit Argument "graphify" installiert es Graphify neu dazu.
disable-model-invocation: true
---

# Werkzeuge aktualisieren

Bringt diesen Klon auf den Stand des Repos. Die Versionen selbst hebt niemand hier an: Das tun die Pull Requests von
Dependabot bzw. Änderungen an `.nvmrc`, `global.json` und `GRAPHIFY_VERSION` (README „Erste Schritte“).

Argumente: `$ARGUMENTS`

## 1. Neuesten Stand holen

- `git status --short --branch` und `git rev-parse HEAD` (Stand vorher, für Schritt 3 merken).
- Nur wenn der Branch `main` ist und nichts uncommittet ist: `git pull --ff-only`. Sonst nicht pullen, sondern dem
  Menschen sagen, warum (anderer Branch, offene Änderungen, kein Vorspulen möglich), und mit Schritt 2 auf dem
  jetzigen Stand weitermachen. Nie stashen, mergen oder rebasen.

## 2. Werkzeuge einrichten

- `node scripts/einrichten.mjs`, mit `--graphify`, wenn die Argumente „graphify“ enthalten. Timeout 600000 ms.
- Das Skript ist dafür gebaut, aus einer laufenden Sitzung heraus zu laufen: Sperren Sprachserver `node_modules`,
  stellt es den Ordner nach `.node_modules-alt` beiseite und installiert neu. Nicht selbst mit `npm ci`, `npm install`
  oder Löschen von `node_modules` nachhelfen: Scheitert ein Schritt, die Zeilen mit ✗ wörtlich zeigen und aufhören.
- Neues Node oder .NET SDK installiert das Skript nicht, es meldet sie nur (✗). Dann den Befehl aus der Meldung
  nennen, nicht selbst ausführen.

## 3. Plugins für Claude Code

- `git diff --name-only <vorher> HEAD -- .claude/plugins` (nur wenn in Schritt 1 gepullt wurde).
- Hat sich darunter etwas geändert: `claude plugin marketplace update bowling`, dann je geändertem Plugin
  `claude plugin update <plugin>@bowling --scope project`.

## 4. Offene Updates von Dependabot

- `gh pr list --author app/dependabot --state open --json number,title,url,labels,autoMergeRequest,statusCheckRollup`
  (fehlt `gh` oder ist es nicht angemeldet: Schritt überspringen und das im Bericht sagen).
- Auf einen Menschen warten Pull Requests mit dem Label „von Hand prüfen“ (Major-Updates, openapi-typesafe) und solche,
  deren Pflichtprüfungen fehlgeschlagen sind (`statusCheckRollup` mit `FAILURE`): Bei diesen hat Auto-Merge nicht
  gegriffen. Pull Requests mit Auto-Merge, deren Prüfungen noch laufen, erledigen sich selbst.
- Nichts davon selbst mergen, schließen oder kommentieren.

## 5. Bericht

Kurz, auf Deutsch:

- Wie viele Commits der Pull geholt hat (`git log --oneline <vorher>..HEAD | wc -l`) oder warum nicht gepullt wurde.
- Je Werkzeug, was sich geändert hat (Zeilen mit ✓, ! und ✗ aus Schritt 2, Plugins aus Schritt 3). Hat sich nichts
  geändert, das in einem Satz sagen.
- Offene Updates aus Schritt 4, die auf einen Menschen warten: je Zeile Nummer, Titel, Grund (Major, openapi-typesafe,
  Prüfung fehlgeschlagen) und Link. Dazu der Hinweis, dass im Kommentar des Pull Requests steht, was zu tun ist.
- **Neustart nötig**, wenn eins davon zutrifft:
  - das Skript meldet „Neustart nötig“ (npm-Pakete neu, Sprachserver laufen mit den alten),
  - `git diff --name-only <vorher> HEAD -- .config/dotnet-tools.json .claude/` ist nicht leer (neuer C#-Sprachserver,
    Hooks, Plugins oder Einstellungen),
  - Plugins wurden in Schritt 3 aktualisiert.

  Dann: Claude Code beenden und neu starten (im Terminal `/exit`, dann `claude --continue`; in VS Code die Sitzung
  schließen und eine neue öffnen); in VS Code zusätzlich „Developer: Reload Window“, damit dessen Sprachserver die
  neuen Pakete laden. Laufende Vite- oder dotnet-watch-Server neu starten.
