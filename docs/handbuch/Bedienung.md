# Bedienung

## Navigation

Die Kopfleiste führt zu den vier Bereichen [Spiele](Spiele.md), [Neues Spiel](Spiel-erfassen.md),
[Spieler](Spieler-und-Teams.md) und [Statistik](Statistik.md). Ein Klick auf das Logo führt zur Spieleliste.

Jede Ansicht hat eine eigene Adresse, auch ein Statistik-Reiter mit gewähltem Zeitraum, ein gefilterter Ausschnitt der
Spieleliste oder ein einzelnes Spiel, etwa `http://bowlingrechner:5080/stats/teams?zeitraum=2025`. Ihr könnt sie als
Lesezeichen speichern oder als Link verschicken; die Zurück-Taste des Browsers funktioniert wie gewohnt. Ältere
Lesezeichen mit `#` in der Adresse (`…:5080/#/stats`) funktionieren weiter.

## Farbschema

Oben rechts wählt ihr das Farbschema: **System** (folgt der Einstellung von Handy oder Computer), **Hell** oder
**Dunkel**. Die Wahl gilt für diesen Browser.

![Die App im dunklen Farbschema](bilder/dunkel.png)

## Mehrere Geräte gleichzeitig

Die App läuft auf einem Rechner im lokalen Netz; alle Geräte im selben Netz greifen gemeinsam auf dieselben Daten zu.
Änderungen erscheinen auf allen Geräten sofort. Die Anzeige oben rechts zeigt den Zustand der Verbindung:

| Anzeige | Bedeutung |
|---------|-----------|
| **Live** | Änderungen anderer Geräte erscheinen sofort. |
| **Verbinde …** | Die Verbindung wird gerade aufgebaut. |
| **Offline** | Keine Live-Aktualisierung; Änderungen anderer Geräte erscheinen erst nach dem Neuladen. |

Nach einer Unterbrechung lädt die App alles von selbst neu. Wie gleichzeitiges Bearbeiten desselben Spiels abläuft,
steht unter [Spiel erfassen](Spiel-erfassen.md#gleichzeitig-auf-mehreren-geräten).

## Auf dem Handy

Die App passt sich der Bildschirmbreite an. Unten auf jeder Seite steht die Adresse, unter der sie im Netz erreichbar
ist (etwa `http://bowlingrechner:5080`); diese Adresse im Browser des Handys öffnen. Die vier Bereiche stehen auf dem
Handy in einer eigenen Zeile unter dem Logo. Breite Tabellen und die Reiter der Statistik lassen sich seitlich wischen.
Tipp: Auf dem iPhone legt *Teilen → Zum Home-Bildschirm* die App wie ein eigenes Symbol auf den Startbildschirm.

![Die Spieleliste auf dem Handy](bilder/spieleliste-handy.png)

**Nicht erreichbar?** Das Handy muss im selben WLAN sein wie der Rechner. Auf dem iPhone brauchen Browser außer
Safari (Chrome, Firefox, Edge …) die Erlaubnis unter *Einstellungen → Datenschutz & Sicherheit → Lokales Netzwerk*.

## Lange Listen

Bei vielen Spielern, Abenden oder Spielen zeigt die App zunächst einen Ausschnitt:

- **Spieler suchen** filtert Listen, Diagramme und Auswahlen nach Namen (ab 16 Spielern). Sobald etwas im Suchfeld
  steht, erscheint rechts darin ein **×** (**Suche löschen**): Ein Klick oder Tippen leert das Feld, und ihr könnt
  gleich neu tippen. Mit der Tastatur geht das auch mit **Esc**. Auf dem Handy schließt **Suchen** bzw. die
  Eingabetaste die Bildschirmtastatur, damit ihr die Treffer seht (in Auswahlen wie beim Erfassen eines Spiels übernimmt
  sie stattdessen den ersten Treffer); Namen werden dabei nicht autokorrigiert.
- **Alle … anzeigen** bzw. **Weniger anzeigen** klappt Listen auf und zu.
- Ältere Spiele und Abende werden beim Scrollen bzw. mit **Ältere …** nachgeladen.

## Barrierefreiheit

Die App ist vollständig mit der Tastatur bedienbar und für Screenreader beschriftet. Farben und Kontraste erfüllen in
beiden Farbschemata die Anforderungen der WCAG 2.2 (Stufe AA).
