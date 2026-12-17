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
5. **Spiel anlegen** (oder `Strg`+`S`) speichert das Spiel zum ersten Mal. Ab dann speichert die App jede weitere
   Eingabe von selbst; einen Knopf zum Speichern gibt es dann nicht mehr. Oben steht kurz **Wird gespeichert …**, danach
   **Gespeichert.**

Solange ein neues Spiel nicht angelegt ist, zeigt die Seite **Ungespeichert** und warnt beim Verlassen. Klappt das
automatische Speichern nicht (etwa ohne Netz), meldet die App das. Sobald die Verbindung wieder steht, speichert sie
von selbst nach; **Erneut speichern** versucht es sofort.

## Würfe eingeben

Der Spielzettel des Spielers, der gerade dran ist, ist hervorgehoben und mit **am Zug** markiert; daneben (auf dem Handy darüber) steht das
Tastenfeld mit seinem Namen, dem aktuellen Frame und wie viele Pins höchstens noch möglich sind.

- Eine Zahl tippen = so viele Pins sind gefallen, **–** = keiner.
- **X** = Strike (alle zehn mit dem ersten Wurf), **/** = Spare (den Rest mit dem zweiten Wurf).
- Unmögliche Werte sind gesperrt; im 10. Frame gibt die App die Bonuswürfe frei, wenn sie zustehen.
- **↶ Rückgängig** nimmt den zuletzt eingetragenen Wurf zurück. Gehört er einem anderen Spieler, steht dessen Name
  in Klammern dahinter.
- **Nach jedem Frame automatisch zum nächsten Spieler** wechselt nach jedem fertigen Frame zu dem Spieler, der dran
  ist. Ausgeschaltet bleibt ein Spieler ausgewählt, bis ihr einen anderen Spielzettel antippt.
- Dran ist, wer die wenigsten Frames fertig hat; bei Gleichstand, wer seinen Frame schon begonnen hat, sonst der Erste
  in der Reihenfolge der Spielzettel. Das gilt auch nach dem Neuladen der Seite und auf anderen Geräten.
- Einen Spielzettel antippen wählt diesen Spieler aus, etwa um einen Wurf zu korrigieren. **Rückgängig** wirkt dann
  auf ihn.
- Das **✕** am Spielzettel nimmt den Spieler aus dem Spiel (mit Rückfrage, wenn er schon Würfe hat).

### Wenn jemand später dazukommt

Fügt ihr jemanden hinzu, während das Spiel schon läuft, fragt die App nach, wie es für ihn weitergeht (bei einem Team
oder der Aufstellung einmal für alle Neuen):

![Rückfrage, wenn jemand in ein laufendes Spiel dazukommt](bilder/spieler-kommt-dazu.png)

- **Fehlende Frames zuerst nachholen**: Er ist sofort dran und wirft seine fehlenden Frames hintereinander, bis er so
  weit ist wie die anderen. Danach geht es reihum weiter.
- **Reihum mitspielen**: Er reiht sich hinten ein und wirft in jeder Runde einen Frame mit, ab der Runde, die gerade
  läuft. Seine fehlenden Frames wirft er, wenn die anderen fertig sind. Am Spielzettel steht, ab welchem Frame der
  anderen er dabei ist (etwa **ab Frame 4 dabei**).
- **Abbrechen** (oder `Esc`, oder neben die Rückfrage tippen) fügt niemanden hinzu.

In beiden Fällen spielt er ein ganzes Spiel mit zehn Frames, Ergebnis und Statistik zählen wie bei allen anderen. Die
Wahl gilt auf allen Geräten. Werfen andere weiter, während die Rückfrage offen ist, zählt der Stand beim Antippen. Hat
ein anderes Gerät denselben Spieler inzwischen schon hinzugefügt, verschwindet die Rückfrage, und es gilt dessen Wahl.

Mit der Tastatur geht es schneller: `0`–`9` für die Pins, `X` für Strike, `/` für Spare, `-` für keinen Pin,
`Rücktaste` für Rückgängig und bei einem neuen Spiel `Strg`+`S` zum Anlegen.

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
Eingaben auf einem Gerät erscheinen auf den anderen sofort, auch wer **am Zug** ist. Neu angelegte oder umbenannte
Spieler erscheinen ebenfalls von selbst.

Ihr könnt auch auf mehreren Geräten gleichzeitig eintragen, etwa jeder für sich selbst: Tippt dazu auf jedem Gerät den
eigenen Spielzettel an. Die App führt die Eingaben zusammen, auch wenn sie im selben Moment gespeichert werden, und
das gilt ebenso für Datum, Ort und Notizen. Ein Gerät, das kurz kein Netz hatte, holt nach dem Wiederverbinden alles
nach und speichert seine eigenen Eingaben.

Nur wenn zwei Geräte dieselbe Stelle verschieden ändern (etwa verschiedene Würfe für denselben Spieler oder beide die
Notizen), zeigt die App: „Dieses Spiel wurde gleichzeitig auf einem anderen Gerät an derselben Stelle geändert …“.
Dann wählt ihr:

- **Stand vom anderen Gerät laden** – verwirft die eigenen, noch nicht gespeicherten Eingaben.
- **Meine Fassung trotzdem speichern** – überschreibt den Stand des anderen Geräts.

Wird das Spiel auf einem anderen Gerät gelöscht, meldet die App das; weitere Eingaben werden dann nicht mehr
gespeichert.
