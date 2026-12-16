# Spieler und Teams

Unter **Spieler** verwaltet ihr Spieler und Teams, jeweils auf einem eigenen Reiter: **Spieler** und **Teams**. Ein
Klick auf einen Namen öffnet die [Seite des Spielers](#seite-eines-spielers) mit seinen persönlichen Auswertungen.

![Die Spielerliste](bilder/spielerliste.png)

## Spieler

- **Anlegen:** Name eintragen, optional ein Team wählen, **Spieler anlegen**.
- **Team wechseln:** die Auswahl neben dem Spieler (**Kein Team** = keinem Team zugeordnet).
- **Umbenennen:** neuen Namen eintragen, **Speichern**. Der neue Name gilt auch in allen bisherigen Spielen.
- **Löschen:** nur für Spieler ohne Spiele möglich. Wer schon gespielt hat, bleibt erhalten, damit Ergebnisse und
  Statistik vollständig bleiben.
- **Statistik** öffnet die Seite des Spielers.

Unter jedem Namen stehen die Zahl der Spiele, wann er zuletzt gespielt hat und sein Team.

Über der Liste gibt es eine Suche, einen Filter nach Team (**Alle Teams**, **Ohne Team** oder ein bestimmtes Team) und
die Sortierung nach **Name**, **Zuletzt gespielt** oder **Meiste Spiele**. Haben manche Spieler länger als ein Jahr
nicht gespielt, kommt ein Filter dazu: **Aktive und ehemalige**, **Aktiv (letzte 12 Monate)** oder
**Länger nicht gespielt**. Lange Listen zeigen zunächst 50 Spieler, **Weitere … anzeigen** die nächsten.

Suche, Filter und Sortierung bleiben erhalten, wenn ihr zu den **Teams** und zurück wechselt oder eine andere Seite
öffnet. Erst beim Schließen des Browser-Tabs setzen sie sich zurück. Für die Suche auf dem Reiter **Teams** gilt dasselbe.

## Teams

![Die Teamliste](bilder/teamliste.png)

Der Reiter **Teams** oben auf der Seite **Spieler** führt zur Teamliste.

- **Anlegen:** Name eintragen, **Team anlegen**. Spieler ordnet ihr im Reiter **Spieler** zu.
- **Umbenennen** und **Löschen** wie bei Spielern. Beim Löschen eines Teams bleiben seine Spieler erhalten, sind dann
  aber keinem Team mehr zugeordnet.

Unter jedem Team stehen die Zahl seiner Spieler und ihre Namen; ein Klick auf einen Namen öffnet die Seite des Spielers. Ab 16 Teams gibt es eine Suche; die Liste zeigt dann
zunächst nur einen Teil, **Alle … anzeigen** den Rest.

Teams werden im Reiter [Teams der Statistik](Statistik.md#teams) verglichen und lassen sich beim
[Erfassen eines Spiels](Spiel-erfassen.md#neues-spiel-anlegen) mit einem Klick komplett hinzufügen.

## Seite eines Spielers

![Die Seite eines Spielers](bilder/spielerseite.png)

Oben wählt ihr den **Zeitraum** (siehe [Statistik](Statistik.md#zeitraum)). Ausgewertet werden nur abgeschlossene
Spiele.

**Kennzahlen**

| Kennzahl | Bedeutung |
|----------|-----------|
| Spiele | Anzahl abgeschlossener Spiele, darunter das Datum des letzten |
| Schnitt | Durchschnittliche Punktzahl, darunter der Abstand zum Schnitt aller Spieler |
| Form | Ob die letzten 5 Spiele besser (↗), gleich (→) oder schlechter (↘) waren als die davor; ab 8 Punkten Unterschied gilt die Form als steigend bzw. fallend. Angezeigt ab 8 Spielen im Zeitraum |
| Bestes Spiel | Höchste Punktzahl, darunter das schwächste Spiel |
| Strikes / Spiel, Spares / Spiel | Durchschnitt je Spiel, darunter die Summe |
| Siege | Spiele mit mindestens einem Gegner, in denen der Spieler die höchste Punktzahl hatte |

**Bereiche darunter**

- **Formkurve:** jedes Spiel als Punkt, dazu der Schnitt der jeweils letzten 5 Spiele und der Schnitt aller Spieler.
  Bei mehr als 150 Spielen im Zeitraum (etwa über mehrere Jahre) werden die Punkte kleiner und der Schnitt läuft über
  die letzten 20 Spiele. Ein Klick auf einen Punkt öffnet den Spielzettel.
- **Spielerprofil:** Stärken und Schwächen im Vergleich zur Gruppe (wie im Reiter [Profil](Statistik.md#profil)).
- **Frame-Auswertung:** wie im Reiter [Frames](Statistik.md#frames), nur für diesen Spieler.
- **Gegner:** Bilanz gegen jeden, mit dem er gemeinsam gespielt hat. Ein Duell gewinnt, wer im selben Spiel mehr
  Punkte hat. Spalten: Spiele, Siege–Unentschieden–Niederlagen, Anteil gewonnen und eigener Schnitt gegenüber dem des
  Gegners.
- **Rekorde & Meilensteine:** welche [Meilensteine](Begriffe.md#meilensteine) er erreicht hat, wo er in den
  Bestenlisten steht und was er zuletzt geschafft hat.
- **Letzte Spiele:** Datum, Ergebnis und Platz in jedem Spiel, mit Link zum Spielzettel.
