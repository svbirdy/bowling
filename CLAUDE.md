# Hinweise für Claude

## Barrierefreiheit (WCAG 2.2 AA)

- Die Oberfläche muss WCAG 2.2 AA erfüllen. Geprüft wird das mit `npm run test:a11y` in `src/bowling.client`
  (Playwright + axe-core, Desktop und Handy, eigenes Backend mit Demodaten auf den Ports 5091/5183).
- Jede Seite steht in `src/bowling.client/e2e/accessibility.e2e.ts` in `pages`. Der Typ verlangt einen Eintrag je
  Route aus `src/lib/router.ts`: Eine neue Route dort zuerst hier eintragen. Neue Statistik-Reiter kommen über
  `STATS_PATHS` von selbst hinzu. Eine neue Variante einer bestehenden Route (anderer Zustand, Dialog) zusätzlich
  in die Liste der Route aufnehmen.
- Nach Änderungen an Oberfläche oder Farben `npm run test:a11y` ausführen. Verstöße in der App beheben, Regeln im
  Test nicht abschalten.
