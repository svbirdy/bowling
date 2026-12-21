#!/usr/bin/env node
// Code-Graph mit Graphify (freiwillig; README „Claude Code: Code-Graph (Graphify)“).
// Aufruf vom Repo aus: node scripts/graph.mjs <befehl> [argumente], z. B.
//   node scripts/graph.mjs affected "src/Bowling.Server/Data/BowlingDbContext.cs::GameEntry"
//   node scripts/graph.mjs callers BowlingScorer.Score
// Vor jedem Befehl wird graphify-out/ aktuell gehalten: Fehlt der Graph, baut ihn `graphify extract --code-only`
// (lokal per Tree-sitter, kein LLM), haben sich Dateien geändert, aktualisiert ihn `graphify update`. Danach geht der
// Befehl unverändert an graphify. Immer im Wurzelverzeichnis des Repos, denn graphify schreibt nach ./graphify-out.
// `node scripts/graph.mjs --aktualisieren` aktualisiert nur. Fehlt Graphify, endet das Skript mit Hinweis und Code 1.
// Die Hooks in .claude/hooks lesen Version und Fundort von hier (graphifyFinden, GRAPHIFY_VERSION).
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

/** Version, die das Repo erwartet (einzige Stelle; scripts/einrichten.mjs installiert genau diese). */
export const GRAPHIFY_VERSION = '0.9.132'

/** Python 3.13 fest: Für neuere Versionen fehlen teils fertige Pakete von tree-sitter (dann bräuchte es einen C-Compiler). */
export const GRAPHIFY_INSTALLIEREN = `uv tool install --python 3.13 --reinstall graphifyy==${GRAPHIFY_VERSION}`

export const UV_INSTALLIEREN =
  process.platform === 'win32' ? 'winget install astral-sh.uv' : 'curl -LsSf https://astral.sh/uv/install.sh | sh'

export const PROJEKT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const GRAPH = path.join(PROJEKT, 'graphify-out', 'graph.json')
const STAND = path.join(PROJEKT, 'graphify-out', '.bowling-stand')

/** Ohne LLM: Auch `update` und die Gruppierung sollen nie ein Sprachmodell (und damit Token oder Schlüssel) brauchen. */
const UMGEBUNG = { ...process.env, GRAPHIFY_BACKEND: 'none' }

function version(programm) {
  const lauf = spawnSync(programm, ['--version'], { encoding: 'utf8', windowsHide: true })
  if (lauf.error || lauf.status !== 0) return undefined
  return /graphify\s+(\S+)/.exec(lauf.stdout)?.[1] ?? ''
}

/**
 * Sucht das Programm graphify: GRAPHIFY_BIN, dann PATH, dann die Ablage von `uv tool` (~/.local/bin u. a.), die nach
 * der Installation oft erst in neuen Terminals im PATH steht.
 * @returns {{ pfad: string, version: string } | undefined}
 */
export function graphifyFinden() {
  const datei = process.platform === 'win32' ? 'graphify.exe' : 'graphify'
  const ordner = [process.env.UV_TOOL_BIN_DIR, process.env.XDG_BIN_HOME, path.join(os.homedir(), '.local', 'bin')]
  const kandidaten = [process.env.GRAPHIFY_BIN, 'graphify', ...ordner.filter(Boolean).map((o) => path.join(o, datei))]
  for (const pfad of kandidaten.filter(Boolean)) {
    if (pfad !== 'graphify' && !existsSync(pfad)) continue
    const gefunden = version(pfad)
    if (gefunden !== undefined) return { pfad, version: gefunden }
  }
  return undefined
}

/** Fingerabdruck aller Dateien, die Git kennt oder kennen würde (Pfad und Änderungszeit), plus Ignore-Regeln. */
function dateienStand(graphifyVersion) {
  const git = spawnSync('git', ['ls-files', '-co', '--exclude-standard', '-z'], { cwd: PROJEKT, encoding: 'utf8' })
  if (git.error || git.status !== 0) return undefined
  const hash = createHash('sha1').update(`${graphifyVersion}\n`)
  for (const datei of git.stdout.split('\0').filter(Boolean).sort()) {
    let zeit = 0
    try {
      zeit = statSync(path.join(PROJEKT, datei)).mtimeMs
    } catch {
      // gelöscht, aber noch nicht aus dem Index: zählt als Änderung über die Zeit 0
    }
    hash.update(`${datei}\0${zeit}\n`)
  }
  return hash.digest('hex')
}

function graphifyLaufen(graphify, argumente) {
  const lauf = spawnSync(graphify.pfad, argumente, { cwd: PROJEKT, env: UMGEBUNG, encoding: 'utf8', windowsHide: true })
  if (lauf.error || lauf.status !== 0) {
    const ausgabe = `${lauf.stdout ?? ''}${lauf.stderr ?? ''}`.trim().split('\n').slice(-15).join('\n')
    throw new Error(`graphify ${argumente.join(' ')} ist fehlgeschlagen:\n${lauf.error?.message ?? ausgabe}`)
  }
}

/** Baut oder aktualisiert graphify-out/ nur, wenn sich seit dem letzten Lauf Dateien geändert haben. */
export function graphAktualisieren(graphify) {
  const stand = dateienStand(graphify.version)
  const vorher = existsSync(STAND) ? readFileSync(STAND, 'utf8').trim() : ''
  if (existsSync(GRAPH) && stand && stand === vorher) return 'aktuell'

  const beginn = Date.now()
  // update --force: Nach Löschungen hat der Graph weniger Knoten; ohne --force ließe graphify ihn dann veraltet stehen.
  const neu = !existsSync(GRAPH)
  graphifyLaufen(graphify, neu ? ['extract', '.', '--code-only'] : ['update', '.', '--force'])
  mkdirSync(path.dirname(STAND), { recursive: true })
  if (stand) writeFileSync(STAND, `${stand}\n`)
  const sekunden = ((Date.now() - beginn) / 1000).toFixed(1).replace('.', ',')
  return `${neu ? 'neu gebaut' : 'aktualisiert'} (${sekunden} s)`
}

function hauptprogramm(argumente) {
  if (argumente.length === 0 || ['-h', '--help', 'hilfe'].includes(argumente[0])) {
    process.stdout.write(
      'Aufruf: node scripts/graph.mjs <befehl> [argumente] | --aktualisieren\n' +
        'Befehle wie bei graphify, mit Bezeichnern statt Fragen: affected X, callers X, importers DATEI, tests X,\n' +
        'path A B, explain X, query "Bezeichner …", god-nodes, cycles. Gleichnamiges in C# und TS: DATEI::Symbol.\n',
    )
    return 0
  }

  const graphify = graphifyFinden()
  if (!graphify) {
    process.stderr.write(
      `Graphify ist nicht installiert (freiwillig). Ohne Graph: LSP-Werkzeug (findReferences, incomingCalls) oder Grep.\n` +
        `Installieren: ${UV_INSTALLIEREN}, dann ${GRAPHIFY_INSTALLIEREN}\n`,
    )
    return 1
  }
  if (graphify.version !== GRAPHIFY_VERSION) {
    process.stderr.write(
      `Hinweis: graphify ${graphify.version} installiert, das Repo erwartet ${GRAPHIFY_VERSION} (${GRAPHIFY_INSTALLIEREN}).\n`,
    )
  }

  try {
    const ergebnis = graphAktualisieren(graphify)
    if (ergebnis !== 'aktuell' || argumente[0] === '--aktualisieren') process.stderr.write(`Graph ${ergebnis}.\n`)
  } catch (fehler) {
    process.stderr.write(`${fehler.message}\n`)
    return 1
  }
  if (argumente[0] === '--aktualisieren') return 0

  const lauf = spawnSync(graphify.pfad, argumente, { cwd: PROJEKT, env: UMGEBUNG, stdio: 'inherit', windowsHide: true })
  if (lauf.error) {
    process.stderr.write(`${lauf.error.message}\n`)
    return 1
  }
  return lauf.status ?? 1
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  process.exitCode = hauptprogramm(process.argv.slice(2))
}
