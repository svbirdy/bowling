#!/usr/bin/env node
// Aufgerufen von den Git-Hooks in .githooks (post-merge, post-rewrite, post-checkout) nach git pull, merge, rebase und
// Branchwechsel:  node scripts/nach-git.mjs <vorher> <nachher>
// Haben sich dabei Versionen von Werkzeugen oder Paketen geändert (Lockfiles, .nvmrc, global.json, Graphify …), bringt
// es den Rechner mit scripts/einrichten.mjs auf den neuen Stand. Sonst tut es nichts und kostet keine Zeit.
// Hält Git nie auf: Endet immer mit 0, auch wenn die Einrichtung scheitert (die Meldung steht dann im Terminal, und der
// SessionStart-Hook von Claude Code erinnert daran).
// Abschalten: Umgebungsvariable BOWLING_EINRICHTEN=aus (einmalig) oder git config bowling.githooks false (für den Klon;
// danach git config --unset core.hooksPath).
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const PROJEKT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

/** Dateien, deren Änderung bedeutet: Werkzeuge oder Pakete haben eine andere Version. */
const RELEVANT = [
  /^src\/bowling\.client\/package-lock\.json$/,
  /(^|\/)packages\.lock\.json$/,
  /^\.config\/dotnet-tools\.json$/,
  /^\.nvmrc$/,
  /^global\.json$/,
  /^scripts\/(graph|einrichten)\.mjs$/,
]
const PLUGINS = /^\.claude\/plugins\//

function hauptprogramm([vorher, nachher]) {
  if ((process.env.BOWLING_EINRICHTEN ?? '').toLowerCase() === 'aus') return
  if (!vorher || !nachher || /^0+$/.test(vorher)) return
  const diff = spawnSync('git', ['diff', '--name-only', vorher, nachher], { cwd: PROJEKT, encoding: 'utf8' })
  if (diff.error || diff.status !== 0) return
  const dateien = diff.stdout.split('\n').filter(Boolean)

  if (dateien.some((datei) => PLUGINS.test(datei))) {
    console.log(
      '\n[bowling] Plugins für Claude Code geändert: in Claude Code /werkzeuge-aktualisieren aufrufen ' +
        '(oder claude plugin marketplace update bowling) und neu starten.',
    )
  }
  const geaendert = dateien.filter((datei) => RELEVANT.some((muster) => muster.test(datei)))
  if (geaendert.length === 0) return

  console.log(`\n[bowling] Versionen geändert (${geaendert.join(', ')}): node scripts/einrichten.mjs --nach-git`)
  spawnSync(process.execPath, [path.join(PROJEKT, 'scripts', 'einrichten.mjs'), '--nach-git'], {
    cwd: PROJEKT,
    stdio: 'inherit',
  })
}

try {
  hauptprogramm(process.argv.slice(2))
} catch (fehler) {
  console.log(`[bowling] Werkzeuge nicht nachgezogen: ${fehler.message}. Später: node scripts/einrichten.mjs`)
}
process.exit(0)
