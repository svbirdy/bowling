// PostToolUse-Hook für Claude Code (eingetragen in .claude/settings.json):
// Nach Edit/Write an einer Datei des Clients läuft Oxlint auf genau diese Datei, mit denselben Regeln wie
// `npm run lint` (--deny-warnings). Funde gehen per Exit-Code 2 auf stderr an Claude zurück. Alles andere
// (andere Dateien, Oxlint nicht installiert, kaputte Eingabe) endet still mit 0 und hält niemanden auf.
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ENDUNGEN = new Set(['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs'])
const AUSGENOMMEN = ['node_modules', 'dist']

function beenden(code, text) {
  if (text) process.stderr.write(text)
  process.exit(code)
}

let eingabe
try {
  eingabe = JSON.parse(readFileSync(0, 'utf8'))
} catch {
  beenden(0)
}

const datei = eingabe?.tool_input?.file_path
if (typeof datei !== 'string' || !ENDUNGEN.has(path.extname(datei).toLowerCase())) beenden(0)

const projekt = process.env.CLAUDE_PROJECT_DIR || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const client = path.join(projekt, 'src', 'bowling.client')
const relativ = path.relative(client, path.resolve(datei))
if (relativ.startsWith('..') || path.isAbsolute(relativ)) beenden(0)
if (relativ.split(path.sep).some((teil) => AUSGENOMMEN.includes(teil))) beenden(0)
if (!existsSync(datei)) beenden(0)

const oxlint = path.join(client, 'node_modules', 'oxlint', 'bin', 'oxlint')
if (!existsSync(oxlint)) beenden(0)

const lauf = spawnSync(process.execPath, [oxlint, '--deny-warnings', relativ], { cwd: client, encoding: 'utf8' })
if (lauf.error || lauf.status === 0) beenden(0)

const ausgabe = `${lauf.stdout ?? ''}${lauf.stderr ?? ''}`.trim()
beenden(2, `Oxlint (wie npm run lint, Warnungen gelten als Fehler) meldet in src/bowling.client/${relativ.split(path.sep).join('/')}:\n${ausgabe}\n`)
