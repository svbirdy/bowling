---
name: werkzeuge-aktualisieren
description: Bringt den lokalen Rechner auf den Stand von main, das Dependabot aktuell hält - Pull, dotnet-Tools (C#-Sprachserver), NuGet- und npm-Pakete (TypeScript-Sprachserver, Oxlint), Chromium für Playwright, Graphify, Plugins für Claude Code - und meldet Updates für Node, .NET SDK und Claude Code. Hebt selbst keine Versionen an. Argumente "system" (installiert das .NET SDK-Update per winget) und "graphify" (installiert Graphify dazu).
disable-model-invocation: true
---

# Werkzeuge aktualisieren

Bringt diesen Rechner auf den Stand von `main`. Aktuell hält `main` Dependabot (README „Abhängigkeiten aktuell
halten“): mit Wartezeit, Lockfiles und allen Pflichtprüfungen. Dieser Befehl holt deshalb nie selbst neuere Versionen
aus dem Netz und ändert keine Lockfiles; sonst liefe der Rechner mit ungeprüften Versionen und anders als die CI.
Ausnahme sind Programme außerhalb des Repos (Node, .NET SDK, Claude Code): Für sie meldet er Sicherheits- und
Patch-Updates und installiert mit `system` das .NET SDK.

Argumente: `$ARGUMENTS`

## 1. Neuesten Stand holen

- `git status --short --branch` und `git rev-parse HEAD` (Stand vorher, für Schritt 3 merken).
- Nur wenn der Branch `main` ist und nichts uncommittet ist: `git pull --ff-only`. Sonst nicht pullen, sondern dem
  Menschen sagen, warum (anderer Branch, offene Änderungen, kein Vorspulen möglich), und mit Schritt 2 auf dem
  jetzigen Stand weitermachen. Nie stashen, mergen oder rebasen.

## 2. Werkzeuge einrichten

- Hat der Pull in Schritt 1 Versionen geändert, hat der Git-Hook (`.githooks/post-merge` → `scripts/nach-git.mjs`)
  das Skript schon ausgeführt; seine Ausgabe (`[bowling] …`) steht in der Ausgabe des Pulls. Trotzdem hier noch einmal
  ausführen: Es ist schnell, wenn alles passt, und meldet zusätzlich Programmupdates.

- `node scripts/einrichten.mjs`, mit `--graphify`, wenn die Argumente „graphify“ enthalten, und mit `--system`, wenn
  sie „system“ enthalten. Timeout 600000 ms.
- Das Skript ist dafür gebaut, aus einer laufenden Sitzung heraus zu laufen: Sperren Sprachserver `node_modules`,
  stellt es den Ordner nach `.node_modules-alt` beiseite und installiert neu. Nicht selbst mit `npm ci`, `npm install`
  oder Löschen von `node_modules` nachhelfen: Scheitert ein Schritt, die Zeilen mit ✗ wörtlich zeigen und aufhören.
- Zu altes Node oder .NET SDK (unter der Mindestversion) meldet das Skript mit ✗. Verfügbare Updates für Node, .NET
  SDK und Claude Code meldet es mit !. Die Befehle aus diesen Meldungen nennen, nicht selbst ausführen: Node und
  Claude Code laufen gerade selbst, das .NET SDK installiert nur das Skript mit `system`.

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
- Verfügbare Updates für Node, .NET SDK und Claude Code jeweils mit dem Befehl aus der Meldung; beim .NET SDK den
  Hinweis auf `/werkzeuge-aktualisieren system`.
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
