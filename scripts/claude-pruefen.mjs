#!/usr/bin/env node
// Prüft die Einrichtung für Claude Code (.claude), damit sie bei jedem, der das Repo zieht, gleich funktioniert:
// - JSON-Dateien (settings.json, Marketplace, plugin.json, .lsp.json) lassen sich lesen.
// - Jedes Plugin im Marketplace hat ein plugin.json mit gleichem Namen und einer Version; enabledPlugins nennt nur
//   Plugins, die es gibt.
// - Jede Datei, die ein Hook in settings.json aufruft, gibt es, und alle Skripte in .claude/hooks und scripts sind
//   gültiges JavaScript (node --check).
// - Jeder Skill in .claude/skills hat ein SKILL.md mit name (gleich dem Ordner) und description.
// - Ändert sich etwas an einem Plugin, steigt dessen Version in plugin.json. Claude Code legt Plugins nach Version in
//   einem Cache ab (~/.claude/plugins/cache/bowling/<plugin>/<version>); ohne neue Version bekämen andere die
//   Änderung nicht.
//
//   node scripts/claude-pruefen.mjs                    # lokal: auch nicht committete Änderungen gegen origin/main
//   node scripts/claude-pruefen.mjs --basis <commit>   # CI: Commits seit <commit> bis HEAD
//
// Exit 1 bei einem Fund.
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const PROJEKT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const PLUGINS = '.claude/plugins'
const MARKETPLACE = `${PLUGINS}/.claude-plugin/marketplace.json`

const funde = []
const git = (...args) => execFileSync('git', args, { cwd: PROJEKT, encoding: 'utf8' }).trim()
const zeilen = (text) => text.split('\n').filter(Boolean)

function json(datei) {
  try {
    return JSON.parse(readFileSync(path.join(PROJEKT, datei), 'utf8'))
  } catch (fehler) {
    funde.push(`${datei}: ${fehler.code === 'ENOENT' ? 'fehlt' : `kein gültiges JSON (${fehler.message})`}`)
    return undefined
  }
}

// Marketplace und Plugins
const marketplace = json(MARKETPLACE)
const plugins = new Map()
for (const eintrag of marketplace?.plugins ?? []) {
  const ordner = path.posix.join(PLUGINS, eintrag.source)
  const manifest = json(`${ordner}/.claude-plugin/plugin.json`)
  if (!manifest) continue
  if (manifest.name !== eintrag.name) funde.push(`${ordner}: plugin.json heißt „${manifest.name}“, Marketplace „${eintrag.name}“`)
  if (!/^\d+\.\d+\.\d+$/.test(manifest.version ?? '')) funde.push(`${ordner}: plugin.json braucht "version" (x.y.z)`)
  for (const datei of readdirSync(path.join(PROJEKT, ordner)).filter((d) => d.endsWith('.json'))) json(`${ordner}/${datei}`)
  plugins.set(eintrag.name, { ordner, version: manifest.version })
}

// settings.json: Plugins und Hooks
const settings = json('.claude/settings.json')
for (const [name, an] of Object.entries(settings?.enabledPlugins ?? {})) {
  const [plugin, quelle] = name.split('@')
  if (an && quelle === marketplace?.name && !plugins.has(plugin)) funde.push(`settings.json: Plugin ${name} gibt es nicht`)
}
const hookDateien = Object.values(settings?.hooks ?? {})
  .flat()
  .flatMap((gruppe) => gruppe.hooks ?? [])
  .flatMap((hook) => [hook.command, ...(hook.args ?? [])])
  .filter((teil) => typeof teil === 'string' && teil.includes('${CLAUDE_PROJECT_DIR}/'))
  .map((teil) => teil.replace('${CLAUDE_PROJECT_DIR}/', ''))
for (const datei of hookDateien) {
  if (!existsSync(path.join(PROJEKT, datei))) funde.push(`settings.json: Hook ruft ${datei} auf, die Datei fehlt`)
}

// Skills
const SKILLS = '.claude/skills'
const skills = existsSync(path.join(PROJEKT, SKILLS)) ? readdirSync(path.join(PROJEKT, SKILLS)) : []
for (const skill of skills) {
  const datei = `${SKILLS}/${skill}/SKILL.md`
  if (!existsSync(path.join(PROJEKT, datei))) {
    funde.push(`${datei} fehlt`)
    continue
  }
  const kopf = /^---\r?\n([\s\S]*?)\r?\n---/.exec(readFileSync(path.join(PROJEKT, datei), 'utf8'))?.[1] ?? ''
  const name = /^name:\s*(.+?)\s*$/m.exec(kopf)?.[1]
  if (name !== skill) funde.push(`${datei}: name im Kopf („${name ?? 'fehlt'}“) muss „${skill}“ heißen`)
  if (!/^description:\s*\S/m.test(kopf)) funde.push(`${datei}: description im Kopf fehlt`)
}

// Skripte
const skripte = ['.claude/hooks', 'scripts'].flatMap((ordner) =>
  readdirSync(path.join(PROJEKT, ordner))
    .filter((d) => d.endsWith('.mjs'))
    .map((d) => `${ordner}/${d}`),
)
for (const datei of skripte) {
  const lauf = spawnSync(process.execPath, ['--check', path.join(PROJEKT, datei)], { encoding: 'utf8' })
  if (lauf.status !== 0) funde.push(`${datei}: ${lauf.stderr.trim().split('\n').slice(0, 5).join('\n    ')}`)
}

// Version bei geänderten Plugins
const index = process.argv.indexOf('--basis')
const angegeben = index < 0 ? null : process.argv[index + 1]
let basis
if (angegeben === null) {
  try {
    basis = git('merge-base', 'origin/main', 'HEAD')
  } catch {
    console.log('Kein origin/main: Versionen der Plugins nicht verglichen.')
  }
} else if (angegeben && !/^0+$/.test(angegeben)) {
  basis = angegeben
} else {
  console.log('Kein Vergleichsstand (neuer Branch): Versionen der Plugins nicht verglichen.')
}
if (basis) {
  const geaendert = new Set(zeilen(git('diff', '--name-only', `${basis}...HEAD`, '--', PLUGINS)))
  if (angegeben === null) {
    for (const d of zeilen(git('diff', '--name-only', 'HEAD', '--', PLUGINS))) geaendert.add(d)
    for (const d of zeilen(git('ls-files', '--others', '--exclude-standard', '--', PLUGINS))) geaendert.add(d)
  }
  for (const [name, { ordner, version }] of plugins) {
    if (![...geaendert].some((d) => d.startsWith(`${ordner}/`))) continue
    let vorher
    try {
      vorher = JSON.parse(git('show', `${basis}:${ordner}/.claude-plugin/plugin.json`)).version
    } catch {
      continue // neues Plugin
    }
    if (vorher === version) {
      funde.push(
        `${name}: Dateien geändert, aber die Version in ${ordner}/.claude-plugin/plugin.json ist noch ${version}. ` +
          'Version anheben, sonst bleibt bei anderen die alte Kopie im Plugin-Cache.',
      )
    }
  }
}

if (funde.length > 0) {
  console.error(`Einrichtung für Claude Code fehlerhaft:\n${funde.map((f) => `  - ${f}`).join('\n')}`)
  process.exit(1)
}
console.log(`Einrichtung für Claude Code in Ordnung (${plugins.size} Plugins, ${skills.length} Skills, ${hookDateien.length} Hooks, ${skripte.length} Skripte).`)
