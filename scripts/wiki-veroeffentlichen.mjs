// Überträgt das Anwenderhandbuch (docs/handbuch samt erzeugter Bilder) in einen ausgecheckten Klon des GitHub-Wikis.
// Das Wiki ist nur eine Kopie: Was dort fehlt, wird gelöscht, was dort geändert wurde, überschrieben. Bearbeitet wird
// das Handbuch im Repository. Committen und pushen erledigt der Workflow „Wiki“ (.github/workflows/wiki.yml).
//
//   node scripts/wiki-veroeffentlichen.mjs <handbuch-ordner> <wiki-klon> [<commit>]
//
// Im Repository verlinken die Seiten einander als Name.md (so funktionieren die Links auch auf GitHub und im Editor);
// im Wiki heißt dieselbe Seite nur Name.

import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const [quelle, ziel, commit] = process.argv.slice(2)
if (!quelle || !ziel) {
  console.error('Aufruf: node scripts/wiki-veroeffentlichen.mjs <handbuch-ordner> <wiki-klon> [<commit>]')
  process.exit(1)
}
if (!existsSync(join(quelle, 'Home.md'))) {
  console.error(`${quelle}: keine Home.md – ist das der Handbuch-Ordner?`)
  process.exit(1)
}
if (!existsSync(join(quelle, 'bilder'))) {
  console.error(`${quelle}/bilder fehlt: erst die Bilder erzeugen (npm run handbuch:bilder in src/bowling.client).`)
  process.exit(1)
}

/** Name.md und Name.md#abschnitt → Name bzw. Name#abschnitt; externe Links und Bilder bleiben. */
const wikiLinks = (text) => text.replace(/\]\(([\w-]+)\.md(#[^)]*)?\)/g, (_, seite, anker = '') => `](${seite}${anker})`)

mkdirSync(ziel, { recursive: true })
for (const eintrag of readdirSync(ziel)) {
  if (eintrag !== '.git') rmSync(join(ziel, eintrag), { recursive: true, force: true })
}

const seiten = readdirSync(quelle).filter((f) => f.endsWith('.md'))
for (const datei of seiten) {
  writeFileSync(join(ziel, datei), wikiLinks(readFileSync(join(quelle, datei), 'utf8')))
}
cpSync(join(quelle, 'bilder'), join(ziel, 'bilder'), { recursive: true })

const stand = commit ? ` (Stand ${commit.slice(0, 7)})` : ''
writeFileSync(
  join(ziel, '_Footer.md'),
  `Automatisch erzeugt aus [docs/handbuch](../tree/main/docs/handbuch)${stand}. ` +
    'Änderungen bitte dort vornehmen: Bearbeitungen im Wiki werden bei der nächsten Veröffentlichung überschrieben.\n',
)

console.log(`${seiten.length} Seiten und ${readdirSync(join(quelle, 'bilder')).length} Bilder nach ${ziel} übertragen${stand}.`)
