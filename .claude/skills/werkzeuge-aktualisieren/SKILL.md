---
name: werkzeuge-aktualisieren
description: Wartungsblick für den eigenen Rechner, etwa einmal pro Woche - nicht nach jedem Pull (den Stand von main ziehen die Git-Hooks in .githooks von selbst nach). Meldet Updates für Node, .NET SDK und Claude Code (installiert mit "system" das .NET SDK), offene Pull Requests von Dependabot, die auf einen Menschen warten, aktualisiert geänderte Plugins für Claude Code und sagt, ob ein Neustart nötig ist. Holt dabei auch main und zieht die Werkzeuge nach. Mit "graphify" installiert es Graphify.
disable-model-invocation: true
---

# Werkzeuge aktualisieren

## Wofür

Ein **Wartungsblick** auf den eigenen Rechner, etwa einmal pro Woche oder wenn etwas klemmt. Er erledigt, was ein
`git pull` nicht kann:

- **Programme außerhalb des Repos:** meldet Updates für Node, .NET SDK und Claude Code (Sicherheitspatches dafür kommen
  nicht über das Repo, es verlangt nur Mindestversionen); `system` installiert das .NET SDK-Update.
- **Dependabot:** listet offene Pull Requests, die auf einen Menschen warten (Major-Updates, openapi-typesafe,
  fehlgeschlagene Prüfungen).
- **Plugins für Claude Code:** aktualisiert sie, wenn sie sich geändert haben.
- **Neustart:** sagt, ob Claude Code, VS Code oder laufende Server neu starten müssen.

Nebenbei holt er `main` und zieht die Werkzeuge nach. Das ist eine Sicherheitsleine für Klone ohne eingeschaltete
Git-Hooks oder nach einem gescheiterten Lauf.

## Wann nicht

- **Nach jedem Pull:** Den Stand von `main` ziehen die Git-Hooks in `.githooks` (`scripts/nach-git.mjs`) von selbst
  nach, sobald sich Lockfiles oder Versionsdateien ändern.
- **Um neuere Versionen als main zu holen:** Das tut der Befehl bewusst nie und ändert auch keine Lockfiles. Neue
  Versionen kommen über Dependabot mit Wartezeit, Lockfiles und allen Pflichtprüfungen (README „Abhängigkeiten aktuell
  halten“); lokal geholte wären ungeprüft und anders als in der CI.
- **Zum Einrichten eines frischen Klons:** Dafür `node scripts/einrichten.mjs` im Terminal (README „Erste Schritte“);
  das schaltet auch die Git-Hooks ein.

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
