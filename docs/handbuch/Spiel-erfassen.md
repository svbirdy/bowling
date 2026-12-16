# Spiel erfassen

Ein Spiel hat ein Datum, optional einen Ort und Notizen und einen oder mehrere Spieler. Für jeden Spieler tragt ihr
die Würfe ein; die App rechnet die Punkte laufend aus.

![Ein neues Spiel mit Spielern und Tastenfeld](bilder/neues-spiel.png)

## Neues Spiel anlegen

1. Oben auf **Neues Spiel** (oder in der Spieleliste auf **+ Neues Spiel**).
2. **Datum** prüfen (vorbelegt mit heute), optional **Ort / Bahn** und **Notizen** ausfüllen. Beim Ort schlägt die
   App bereits verwendete Orte vor.
3. Spieler hinzufügen:
   - **Aufstellung vom letzten Spiel** übernimmt alle Spieler des zuletzt erfassten Spiels auf einmal.
   - **+ Team …** fügt alle Spieler eines Teams hinzu. Bei vielen Teams steht stattdessen eine Auswahl
     **+ Ganzes Team hinzufügen …** da.
   - **+ Name** fügt einen einzelnen Spieler hinzu. Ab 16 Spielern gibt es ein Suchfeld, und es erscheinen zuerst die
     zuletzt aktiven Spieler; die übrigen zeigt **Alle … Treffer anzeigen**.
   - Wer noch nicht angelegt ist: Namen unter **Neuer Spieler** eintragen und **Anlegen & hinzufügen**.
4. Würfe eintragen (siehe unten).
5. **Speichern** (oder `Strg`+`S`) legt das Spiel an. Ab dann speichert die App jede weitere Eingabe von selbst.

Solange ein neues Spiel nicht gespeichert ist, zeigt die Seite **Ungespeichert** und warnt beim Verlassen.

## Würfe eingeben

Der Spielzettel des Spielers, der gerade dran ist, ist hervorgehoben; daneben (auf dem Handy darüber) steht das
Tastenfeld mit seinem Namen, dem aktuellen Frame und wie viele Pins höchstens noch möglich sind.

- Eine Zahl tippen = so viele Pins sind gefallen, **–** = keiner.
- **X** = Strike (alle zehn mit dem ersten Wurf), **/** = Spare (den Rest mit dem zweiten Wurf).
- Unmögliche Werte sind gesperrt; im 10. Frame gibt die App die Bonuswürfe frei, wenn sie zustehen.
- **↶ Rückgängig** nimmt den zuletzt eingetragenen Wurf zurück. Gehört er einem anderen Spieler, steht dessen Name
  in Klammern dahinter.
- **Nach jedem Frame automatisch zum nächsten Spieler** wechselt nach jedem fertigen Frame zum nächsten Spieler, der
  noch nicht fertig ist. Ausgeschaltet bleibt ein Spieler ausgewählt, bis ihr einen anderen Spielzettel antippt.
- Einen Spielzettel antippen wählt diesen Spieler aus, etwa um einen Wurf zu korrigieren. **Rückgängig** wirkt dann
  auf ihn.
- Das **✕** am Spielzettel nimmt den Spieler aus dem Spiel (mit Rückfrage, wenn er schon Würfe hat).

Mit der Tastatur geht es schneller: `0`–`9` für die Pins, `X` für Strike, `/` für Spare, `-` für keinen Pin,
`Rücktaste` für Rückgängig und `Strg`+`S` zum Speichern.

![Ein laufendes Spiel auf dem Handy](bilder/spielzettel-handy.png)

## Spielzettel

Der Spielzettel zeigt je Frame die Würfe (`X` Strike, `/` Spare, `–` kein Pin) und darunter die bis dahin erreichten
Punkte, rechts die Gesamtpunktzahl. Ist ein Spieler fertig, steht **fertig** an seinem Zettel.

![Ein laufendes Spiel](bilder/spielzettel-laufend.png)

Bei gespeicherten Spielen markiert der Spielzettel besondere Leistungen, etwa ein Turkey (drei Strikes in Folge),
ein 200er-Spiel oder eine neue persönliche Bestleistung. **Was bedeuten die Meilensteine?** unter den Zetteln erklärt
die Zeichen; die vollständige Liste steht unter [Begriffe](Begriffe.md#meilensteine).

## Abgeschlossene Spiele

Haben alle Spieler ihr Spiel beendet, öffnet sich das Spiel als **Spielzettel** mit dem Hinweis **Abgeschlossen** und
lässt sich nicht versehentlich ändern.

![Ein abgeschlossenes Spiel](bilder/spielzettel-abgeschlossen.png)

**Bearbeiten** gibt es zum Korrigieren frei: Würfe, Spieler, Datum, Ort und Notizen. Änderungen werden wie bei
laufenden Spielen automatisch gespeichert.

## Spiel löschen

**Löschen** oben rechts entfernt das Spiel nach einer Rückfrage endgültig, mit allen Würfen.

## Gleichzeitig auf mehreren Geräten

Ein Spiel kann auf mehreren Geräten offen sein, etwa eines zum Eintragen an der Bahn und ein Handy zum Mitverfolgen.
Eingaben auf einem Gerät erscheinen auf den anderen sofort.

Ändern zwei Geräte dasselbe Spiel, bevor das eine die Änderung des anderen erhalten hat, zeigt die App:
„Dieses Spiel wurde inzwischen auf einem anderen Gerät geändert.“ Dann wählt ihr:

- **Stand vom anderen Gerät laden** – verwirft die eigenen, noch nicht gespeicherten Eingaben.
- **Meine Fassung trotzdem speichern** – überschreibt den Stand des anderen Geräts.

Wird das Spiel auf einem anderen Gerät gelöscht, meldet die App das; weitere Eingaben werden dann nicht mehr
gespeichert.
