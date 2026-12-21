// SessionStart-Hook für Claude Code (eingetragen in .claude/settings.json):
// Stellt die lokalen dotnet-Tools aus .config/dotnet-tools.json bereit (dotnet tool restore), damit der C#-Sprachserver
// (Plugin csharp-lsp, csharp-ls) und dotnet-ef auch bei neuen Mitwirkenden und in Cloud-Sitzungen sofort laufen.
// Sind die Tools schon da, dauert das unter einer Sekunde. Bei Erfolg bleibt der Hook still (stdout käme sonst in
// Claudes Kontext). Schlägt es fehl (offline, kein .NET SDK), erfährt Claude kurz, dass der Sprachserver fehlt;
// die Sitzung startet trotzdem.
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const projekt = process.env.CLAUDE_PROJECT_DIR || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const manifest = path.join(projekt, '.config', 'dotnet-tools.json')

const lauf = spawnSync('dotnet', ['tool', 'restore', '--tool-manifest', manifest], { cwd: projekt, encoding: 'utf8' })
if (!lauf.error && lauf.status === 0) process.exit(0)

const grund = lauf.error ? lauf.error.message : `${lauf.stdout ?? ''}${lauf.stderr ?? ''}`.trim().split('\n').slice(-3).join('\n')
process.stdout.write(
  `Hinweis: "dotnet tool restore" ist fehlgeschlagen, der C#-Sprachserver (csharp-ls) steht in dieser Sitzung nicht ` +
    `zur Verfügung. C#-Code per Grep durchsuchen.\n${grund}\n`,
)
process.exit(0)
