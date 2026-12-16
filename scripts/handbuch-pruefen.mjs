// Prüft, ob eine Änderung an der Oberfläche oder an den Regeln der Auswertung mit einer Anpassung des
// Anwenderhandbuchs (docs/handbuch) einhergeht. Damit bleibt das Handbuch beim Stand der App.
//
// Braucht die Änderung keine neue Beschreibung (interne Umbauten, Farben, Fehlerbehebungen ohne sichtbare Folge), steht
// in einer ihrer Commit-Nachrichten eine eigene Zeile „Handbuch: unverändert“. Die Bildschirmfotos werden ohnehin bei
// jeder Veröffentlichung neu erzeugt.
//
//   node scripts/handbuch-pruefen.mjs                      # lokal: Branch samt nicht committeter Änderungen gegen origin/main
//   node scripts/handbuch-pruefen.mjs --basis <commit>     # CI: Commits seit <commit> bis HEAD
//
// Exit 1, wenn das Handbuch fehlt.

import { execFileSync } from 'node:child_process'

/** Änderungen hier betreffen, was Anwender sehen oder wie gerechnet wird. */
const RELEVANT = [/^src\/bowling\.client\/src\/(?!.*\.test\.tsx?$)/, /^src\/Bowling\.Server\/Domain\//]
const HANDBUCH = /^docs\/handbuch\//
const VERZICHT = /^Handbuch:\s*unverändert\s*$/im

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim()
const lines = (text) => text.split('\n').filter(Boolean)

const index = process.argv.indexOf('--basis')
const lokal = index < 0
const angegeben = lokal ? null : process.argv[index + 1]

// Neuer Branch (Push ohne Vorgänger: 000…): nichts zu vergleichen.
if (angegeben !== null && (!angegeben || /^0+$/.test(angegeben))) {
  console.log('Kein Vergleichsstand (neuer Branch): übersprungen.')
  process.exit(0)
}
const basis = lokal ? git('merge-base', 'origin/main', 'HEAD') : angegeben

const dateien = new Set(lines(git('diff', '--name-only', `${basis}...HEAD`)))
if (lokal) for (const f of lines(git('diff', '--name-only', 'HEAD'))) dateien.add(f)
if (lokal) for (const f of lines(git('ls-files', '--others', '--exclude-standard'))) dateien.add(f)
const nachrichten = git('log', '--no-merges', '--format=%B', `${basis}..HEAD`)

const relevant = [...dateien].filter((f) => RELEVANT.some((r) => r.test(f))).sort()
const handbuch = [...dateien].filter((f) => HANDBUCH.test(f))

if (relevant.length === 0) {
  console.log('Keine Änderung an Oberfläche oder Auswertung: Handbuch nicht betroffen.')
} else if (handbuch.length > 0) {
  console.log(`Oberfläche geändert, Handbuch angepasst (${handbuch.join(', ')}).`)
} else if (VERZICHT.test(nachrichten)) {
  console.log('Oberfläche geändert, laut Commit-Nachricht „Handbuch: unverändert“.')
} else {
  console.error('Oberfläche oder Auswertung geändert, aber das Handbuch (docs/handbuch) nicht:')
  for (const f of relevant) console.error(`  - ${f}`)
  console.error(
    '\nBitte die betroffenen Seiten in docs/handbuch anpassen (was sieht und tut der Anwender jetzt anders?).\n' +
      'Ändert sich für Anwender nichts, in die Commit-Nachricht eine eigene Zeile schreiben:\n\n  Handbuch: unverändert\n',
  )
  process.exit(1)
}
