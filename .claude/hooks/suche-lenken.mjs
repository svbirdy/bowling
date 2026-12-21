// PostToolUse-Hook für Claude Code (eingetragen in .claude/settings.json, Matcher Grep):
// Sucht Claude per Grep nach etwas, das wie ein Bezeichner im Code aussieht (camelCase/PascalCase, auch Klasse.Methode),
// bekommt es danach einen kurzen Hinweis: LSP-Werkzeug für Definition und Verweise, scripts/graph.mjs für die Folgen
// einer Änderung (nur wenn der Graph schon einmal gebaut wurde). Wörtlicher Text (deutsche Beschriftungen, CSS,
// Handbuch) bleibt ohne Hinweis. Höchstens 3 Hinweise je Sitzung. Der Hook blockiert nie und endet immer mit 0.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HOECHSTENS = 3
const KEIN_CODE = /\.(md|css|json|ya?ml|html?|txt|ps1)\b|handbuch|^(md|css|json|yaml|html)$/i

let eingabe
try {
  eingabe = JSON.parse(readFileSync(0, 'utf8'))
} catch {
  process.exit(0)
}

const { pattern, glob, type, path: ort } = eingabe?.tool_input ?? {}
if (typeof pattern !== 'string') process.exit(0)

// \bName\b und Klasse\.Methode sind auch Bezeichner.
const name = pattern.replace(/\\b/g, '').replace(/\\\./g, '.')
const bezeichner = /^[A-Za-z_]\w*(\.[A-Za-z_]\w*)?$/.test(name) && /[a-z][A-Z]/.test(name)
if (!bezeichner || [glob, type, ort].some((wert) => typeof wert === 'string' && KEIN_CODE.test(wert))) process.exit(0)

const zaehler = path.join(os.tmpdir(), `bowling-suche-lenken-${String(eingabe.session_id ?? 'ohne').replace(/\W/g, '')}`)
let bisher = 0
try {
  bisher = Number(readFileSync(zaehler, 'utf8')) || 0
} catch {
  // erster Hinweis dieser Sitzung
}
if (bisher >= HOECHSTENS) process.exit(0)
try {
  writeFileSync(zaehler, String(bisher + 1))
} catch {
  // ohne Zähler kommt der Hinweis eben öfter
}

const projekt = process.env.CLAUDE_PROJECT_DIR || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const graph = existsSync(path.join(projekt, 'graphify-out', 'graph.json'))
const symbol = name.split('.').at(-1)

const hinweis =
  `Hinweis (${bisher + 1}/${HOECHSTENS}): „${name}“ ist ein Bezeichner. Genauer als Grep (trifft auch Kommentare und ` +
  `Gleichnamiges): LSP-Werkzeug, workspaceSymbol mit query "${symbol}", dann findReferences oder incomingCalls an der ` +
  `Fundstelle.` +
  (graph
    ? ` Folgen einer Änderung über Dateien und Tests hinweg: node scripts/graph.mjs affected "${name}" ` +
      `(auch callers, tests; Gleichnamiges in C# und TS als "Datei::${symbol}").`
    : '')

process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: hinweis } }))
process.exit(0)
