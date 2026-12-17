---
name: neue-seite
description: Checkliste für eine neue Seite (Route) oder einen neuen Statistik-Reiter im Bowling-Client, samt Barrierefreiheits-Test, Handbuch-Bild und Handbuch-Abschnitt. Laden, bevor eine Route in router.ts oder ein StatsTab hinzukommt, umbenannt oder entfernt wird.
---

# Neue Seite oder neuer Statistik-Reiter

Die Tests erzwingen einen Teil davon über Typen (`Record<Route['name'], …>`, `Record<StatsTab, …>`): `npm run pruefen`
meldet fehlende Einträge. Diese Liste nennt alle Stellen, auch die ohne Typprüfung.

## A: Neue Route (eigene Seite)

1. `src/bowling.client/src/lib/router.ts`: Fall in `Route` ergänzen, in `parseRoute` erkennen, bei Bedarf eine
   `…Href`-Funktion. Tests in `router.test.ts` (Adresse → Route und zurück).
2. `src/bowling.client/src/App.tsx`: Fall im `switch (route.name)`, Seite unter `src/pages/`.
3. Navigation: Eintrag in `navItems` in `App.tsx` (Kopfleiste, mit `active(route)`) oder Link von einer bestehenden
   Seite.
4. `src/bowling.client/e2e/accessibility.e2e.ts`: Eintrag in `pages` (mindestens ein Zustand; Dialoge und leere
   Zustände als weitere Varianten).
5. `src/bowling.client/e2e/handbuch.e2e.ts`: Bild in `bilder` mit `seiten` (Handbuchseiten, die es einbinden).
6. Handbuch `docs/handbuch/`: Abschnitt mit `![…](bilder/<datei>.png)`. Beschriftungen **fett** und wörtlich wie in
   der App, Anrede „ihr“. Neue Handbuchseite: in `_Sidebar.md` und im Typ `Seite` in `handbuch.e2e.ts` eintragen.

## B: Neuer Statistik-Reiter

1. `router.ts`: Schlüssel in `StatsTab` und Pfad in `STATS_PATHS` (`/stats/<name>`). Accessibility-Test und
   Handbuch-Bildliste übernehmen ihn über `STATS_PATHS` von selbst.
2. `src/pages/StatsPage.tsx`: Eintrag in `TABS` (Beschriftung) und Fall in `TabContent`; die Ansicht als Komponente
   in `src/components/`, Rechenlogik als reine Funktion in `src/lib/` mit `*.test.ts`.
3. `handbuch.e2e.ts`: Dateiname in `statistik` (`statistik-<name>`).
4. `docs/handbuch/Statistik.md`: Abschnitt mit Bild `bilder/statistik-<name>.png`. Neue Kennzahlen zusätzlich in
   `docs/handbuch/Begriffe.md` definieren.
5. Daten: Liefert der Server sie, Skill `neuer-endpunkt`. Sonst aus der Historie rechnen (`useScoreHistory`).

## Bei beiden

- Breite Tabellen in `ScrollTable`, Farben nur aus `lib/colors.ts`/CSS-Variablen, Diagrammfarben über
  `useChartColors()` (siehe CLAUDE.md „Farben“).
- Prüfen: `npm run pruefen`, dann `npm run test:a11y` (startet eigene Server, dauert länger) und
  `npm run handbuch:bilder` (schreibt die Bilder nach `docs/handbuch/bilder`, nicht einchecken).
- Handbuch im selben Commit ändern, sonst schlägt der CI-Job „Handbuch“ fehl.
