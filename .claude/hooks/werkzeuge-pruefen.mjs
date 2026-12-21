// SessionStart-Hook für Claude Code (eingetragen in .claude/settings.json):
// Prüft die Werkzeuge, die nicht über dotnet-tools.json kommen (dafür: dotnet-tools.mjs):
// - src/bowling.client/node_modules: ohne sie laufen weder der TypeScript-Sprachserver noch der Oxlint-Hook.
// - Graphify (freiwillig, Code-Graph über scripts/graph.mjs): fehlt es oder passt die Version nicht.
// Ist alles da, bleibt der Hook still. Sonst bekommt Claude eine Zeile Kontext (additionalContext) und der Mensch einen
// Hinweis (systemMessage). Der Hinweis auf Graphify kommt höchstens alle 7 Tage je Klon (Merker im Git-Verzeichnis);
// BOWLING_GRAPHIFY_HINWEIS=aus schaltet ihn ganz ab. Fehler im Hook selbst halten die Sitzung nie auf.
import { spawnSync } from 'node:child_process'
import { existsSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { GRAPHIFY_INSTALLIEREN, GRAPHIFY_VERSION, PROJEKT, UV_INSTALLIEREN, graphifyFinden } from '../../scripts/graph.mjs'

const WOCHE = 7 * 24 * 60 * 60 * 1000

/** Merker-Datei im (gemeinsamen) Git-Verzeichnis: gilt je Klon, wird nie eingecheckt. */
function merkerDatei() {
  const git = spawnSync('git', ['rev-parse', '--git-common-dir'], { cwd: PROJEKT, encoding: 'utf8' })
  if (git.error || git.status !== 0) return undefined
  return path.resolve(PROJEKT, git.stdout.trim(), 'bowling-graphify-hinweis')
}

function graphifyHinweisFaellig() {
  if ((process.env.BOWLING_GRAPHIFY_HINWEIS ?? '').toLowerCase() === 'aus') return false
  const merker = merkerDatei()
  if (!merker) return true
  if (existsSync(merker) && Date.now() - statSync(merker).mtimeMs < WOCHE) return false
  try {
    writeFileSync(merker, `${new Date().toISOString()}\n`)
  } catch {
    // ohne Merker kommt der Hinweis eben öfter
  }
  return true
}

function uvVorhanden() {
  const lauf = spawnSync('uv', ['--version'], { encoding: 'utf8', windowsHide: true })
  return !lauf.error && lauf.status === 0
}

const fuerClaude = []
const fuerMenschen = []

if (!existsSync(path.join(PROJEKT, 'src', 'bowling.client', 'node_modules', 'typescript', 'bin', 'tsc'))) {
  fuerClaude.push(
    'src/bowling.client/node_modules fehlt: TypeScript-Sprachserver und Oxlint-Hook laufen in dieser Sitzung nicht. ' +
      'Vor Arbeiten am Client den Menschen fragen, ob `npm ci` in src/bowling.client laufen soll.',
  )
  fuerMenschen.push(
    'src/bowling.client/node_modules fehlt: Ohne `npm ci` in src/bowling.client laufen der TypeScript-Sprachserver und ' +
      'der Oxlint-Hook für Claude nicht.',
  )
}

const graphify = graphifyFinden()
if (!graphify) {
  fuerClaude.push(
    'Graphify ist nicht installiert: `node scripts/graph.mjs` steht nicht zur Verfügung. Folgen einer Änderung über ' +
      'das LSP-Werkzeug (findReferences, incomingCalls) und Grep ermitteln.',
  )
  if (graphifyHinweisFaellig()) {
    const schritte = uvVorhanden() ? GRAPHIFY_INSTALLIEREN : `${UV_INSTALLIEREN}, dann ${GRAPHIFY_INSTALLIEREN}`
    fuerMenschen.push(
      `Freiwillig: Mit Graphify (Code-Graph) findet Claude die Folgen einer Änderung schneller. Installieren: ` +
        `${schritte} (README „Claude Code: Code-Graph (Graphify)“). Dieser Hinweis kommt höchstens wöchentlich; ` +
        'abschalten mit der Umgebungsvariable BOWLING_GRAPHIFY_HINWEIS=aus.',
    )
  }
} else if (graphify.version !== GRAPHIFY_VERSION && graphifyHinweisFaellig()) {
  fuerMenschen.push(
    `Graphify ${graphify.version} ist installiert, das Repo erwartet ${GRAPHIFY_VERSION}: ${GRAPHIFY_INSTALLIEREN}`,
  )
}

if (fuerClaude.length > 0 || fuerMenschen.length > 0) {
  const ausgabe = {}
  if (fuerMenschen.length > 0) ausgabe.systemMessage = fuerMenschen.join('\n')
  if (fuerClaude.length > 0) {
    ausgabe.hookSpecificOutput = { hookEventName: 'SessionStart', additionalContext: fuerClaude.join('\n') }
  }
  process.stdout.write(JSON.stringify(ausgabe))
}
process.exit(0)
