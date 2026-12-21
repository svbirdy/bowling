// Prüft, ob die Pflichtprüfungen des Regelsatzes (.github/rulesets/main.json) genau den Jobs der Workflows entsprechen,
// die bei Pull Requests laufen. Sonst wartet ein Pull Request auf eine Prüfung, die nie kommt, oder ein neuer Job
// bliebe ohne Pflicht. Ohne Abhängigkeiten: node scripts/regelsatz-pruefen.mjs (Exit 1 bei Abweichung).
//
// Ausnahme: Ein Job, über dessen Schlüssel die Zeile `  # regelsatz: keine Pflichtprüfung – <Grund>` steht, zählt nicht
// (z. B. Auto-Merge für Dependabot: läuft nur in deren Pull Requests und prüft nichts). Ohne Grund ist das ein Fehler.
//
// Die Workflows werden nicht mit einem vollständigen YAML-Parser gelesen, sondern zeilenweise im Stil dieses Repos
// (zwei Leerzeichen Einrückung). Was das Skript nicht sicher deuten kann, meldet es als Fehler statt zu raten.

import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

/** App-ID von GitHub Actions: Prüfungen müssen von dort kommen, nicht von einer beliebigen App. */
const GITHUB_ACTIONS = 15368

const root = join(import.meta.dirname, '..')
const workflowDir = join(root, '.github', 'workflows')
const errors = []

/** Jobnamen eines Workflows, so wie GitHub sie als Prüfung anzeigt (`name:` des Jobs, sonst sein Schlüssel). */
function jobNames(file) {
  const lines = readFileSync(join(workflowDir, file), 'utf8').split(/\r?\n/)
  const triggers = lines.join('\n')
  // Nur Workflows, die bei Pull Requests laufen, liefern Prüfungen für den Regelsatz. pull_request_target zählt nicht:
  // Solche Jobs laufen im Kontext von main und gehören nicht zu den Prüfungen des Pull Requests.
  if (!/^on:[\s\S]*?^\s+pull_request:/m.test(triggers) && !/^on:[ \t]*\[?[^\n]*\bpull_request(?!\w)/m.test(triggers)) return []

  const start = lines.findIndex((l) => l === 'jobs:')
  if (start < 0) {
    errors.push(`${file}: kein Abschnitt "jobs:" gefunden`)
    return []
  }
  const names = []
  let current = null
  let vorher = ''
  let alle = 0
  for (const line of lines.slice(start + 1)) {
    if (/^\S/.test(line)) break // nächster Abschnitt auf oberster Ebene
    const job = /^ {2}([\w-]+):\s*$/.exec(line)
    if (job) {
      current = { key: job[1], name: null }
      alle++
      const ausnahme = /^ {2}#\s*regelsatz:\s*keine Pflichtprüfung\s*(?:[–-]\s*(.*\S))?\s*$/.exec(vorher)
      if (ausnahme && !ausnahme[1]) errors.push(`${file}: Job "${job[1]}" ist als keine Pflichtprüfung markiert, aber ohne Grund`)
      if (!ausnahme) names.push(current)
      vorher = line
      continue
    }
    vorher = line
    const name = /^ {4}name:\s*(.+?)\s*$/.exec(line)
    if (name && current && current.name === null) current.name = name[1].replace(/^(['"])(.*)\1$/, '$2')
    if (/^ {4}strategy:/.test(line) && current) errors.push(`${file}: Job "${current.key}" nutzt eine Matrix; deren Prüfnamen kann das Skript nicht ableiten`)
  }
  if (alle === 0) errors.push(`${file}: keine Jobs gefunden`)
  return names.map((j) => {
    const shown = j.name ?? j.key
    if (shown.includes('${{')) errors.push(`${file}: Job "${j.key}" hat einen berechneten Namen (${shown})`)
    return { name: shown, file }
  })
}

const jobs = readdirSync(workflowDir)
  .filter((f) => /\.ya?ml$/.test(f))
  .sort()
  .flatMap(jobNames)

const ruleset = JSON.parse(readFileSync(join(root, '.github', 'rulesets', 'main.json'), 'utf8'))
const checks = ruleset.rules.find((r) => r.type === 'required_status_checks')?.parameters.required_status_checks ?? []

const required = new Set(checks.map((c) => c.context))
const existing = new Set(jobs.map((j) => j.name))

for (const c of checks) {
  if (!existing.has(c.context)) errors.push(`Pflichtprüfung "${c.context}" gibt es in keinem Workflow (Job umbenannt oder entfernt?)`)
  if (c.integration_id !== GITHUB_ACTIONS) errors.push(`Pflichtprüfung "${c.context}" kommt nicht von GitHub Actions (integration_id ${c.integration_id})`)
}
for (const j of jobs) {
  if (!required.has(j.name)) errors.push(`Job "${j.name}" (${j.file}) fehlt in den Pflichtprüfungen des Regelsatzes`)
}
const duplicates = jobs.map((j) => j.name).filter((n, i, all) => all.indexOf(n) !== i)
for (const n of new Set(duplicates)) errors.push(`Jobname "${n}" kommt mehrfach vor; GitHub kann die Prüfungen nicht unterscheiden`)

if (errors.length > 0) {
  console.error('Regelsatz und Workflows passen nicht zusammen:')
  for (const e of errors) console.error(`  - ${e}`)
  console.error('\nJobnamen in .github/rulesets/main.json anpassen und mit scripts/regelsatz-anwenden.ps1 auf GitHub übertragen.')
  process.exit(1)
}
console.log(`Regelsatz und Workflows stimmen überein (${jobs.length} Pflichtprüfungen):`)
for (const j of jobs) console.log(`  ✓ ${j.name}  (${j.file})`)

// --github (in der CI): Gilt auf GitHub derselbe Regelsatz wie in der Datei? Lesen geht ohne Admin-Rechte, nur die
// Ausnahmen (bypass_actors) sieht ein Admin allein; die vergleicht scripts/regelsatz-anwenden.ps1 -Pruefen.
if (process.argv.includes('--github')) {
  const repo = process.env.GITHUB_REPOSITORY
  if (!repo) {
    console.error('--github braucht GITHUB_REPOSITORY (owner/name), in GitHub Actions gesetzt.')
    process.exit(1)
  }
  const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'regelsatz-pruefen' }
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`
  const api = async (path) => {
    const res = await fetch(`https://api.github.com/repos/${repo}/${path}`, { headers })
    if (!res.ok) throw new Error(`GitHub-API ${path}: ${res.status} ${await res.text()}`)
    return res.json()
  }

  /** JSON mit sortierten Schlüsseln, damit die Reihenfolge der Felder keine Rolle spielt. */
  const canonical = (value) =>
    JSON.stringify(value, (_, v) =>
      v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b))) : v,
    )
  const compared = (r) => canonical({ name: r.name, target: r.target, enforcement: r.enforcement, conditions: r.conditions, rules: r.rules })

  const summary = (await api('rulesets')).find((r) => r.name === ruleset.name)
  const live = summary && (await api(`rulesets/${summary.id}`))
  const problem = !live
    ? `Regelsatz "${ruleset.name}" fehlt auf GitHub.`
    : compared(live) !== compared(ruleset)
      ? `Regelsatz "${ruleset.name}" auf GitHub weicht von .github/rulesets/main.json ab.`
      : null

  if (!problem) {
    console.log(`\nAuf GitHub gilt derselbe Regelsatz "${ruleset.name}" (Ausnahmen nicht verglichen).`)
  } else {
    const hint = 'Nach dem Merge mit scripts/regelsatz-anwenden.ps1 übertragen.'
    // Im Pull Request ist eine Abweichung erwartbar, wenn er main.json ändert: dort nur warnen, auf main fehlschlagen.
    if (process.env.GITHUB_EVENT_NAME === 'pull_request') {
      console.log(`::warning title=Regelsatz::${problem} ${hint}`)
    } else {
      console.error(`\n${problem} ${hint}`)
      process.exit(1)
    }
  }
}
