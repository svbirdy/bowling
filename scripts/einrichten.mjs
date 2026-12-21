#!/usr/bin/env node
// Richtet einen frischen Klon ein und bringt einen bestehenden auf den Stand des Repos. Beliebig oft ausführbar:
// Was schon passt, wird übersprungen.
//
//   node scripts/einrichten.mjs              # Pflicht: Node, .NET SDK, dotnet-Tools, npm-Pakete, Chromium für Playwright
//   node scripts/einrichten.mjs --graphify   # zusätzlich Graphify installieren (Code-Graph, freiwillig, braucht uv)
//   node scripts/einrichten.mjs --neu        # node_modules ganz neu (npm ci), auch wenn es zum Lockfile passt
//
// npm-Pakete: Fehlt node_modules, läuft npm ci; ist es veraltet, npm install (tauscht nur, was abweicht). Unter Windows
// bricht das Skript vorher ab, wenn Programme aus node_modules laufen (Sprachserver, Vite): Sie sperren ihre Dateien.
//
// Versionen stehen jeweils an einer Stelle: Node in .nvmrc, .NET SDK in global.json, csharp-ls und dotnet-ef in
// .config/dotnet-tools.json, npm-Pakete (TypeScript, Oxlint …) in src/bowling.client/package-lock.json, Graphify in
// scripts/graph.mjs (GRAPHIFY_VERSION). Ist Graphify schon installiert, aber in anderer Version, hebt das Skript es an.
// Der SessionStart-Hook .claude/hooks/werkzeuge-pruefen.mjs nutzt nodeModulesPruefen() von hier.
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { GRAPHIFY_INSTALLIEREN, GRAPHIFY_VERSION, PROJEKT, UV_INSTALLIEREN, graphifyFinden } from './graph.mjs'

const CLIENT = path.join(PROJEKT, 'src', 'bowling.client')
const WINDOWS = process.platform === 'win32'

/** Name eines Pakets aus seinem Schlüssel im Lockfile, z. B. node_modules/@types/react → @types/react. */
function paketName(schluessel) {
  return schluessel.slice(schluessel.lastIndexOf('node_modules/') + 'node_modules/'.length)
}

/**
 * Vergleicht src/bowling.client/node_modules mit package-lock.json über das Lockfile, das npm in node_modules ablegt
 * (node_modules/.package-lock.json). Optionale Pakete (z. B. Binärdateien anderer Plattformen) dürfen fehlen.
 * @returns {{ zustand: 'aktuell' | 'fehlt' | 'veraltet', abweichend: string[] }}
 */
export function nodeModulesPruefen() {
  if (!existsSync(path.join(CLIENT, 'node_modules'))) return { zustand: 'fehlt', abweichend: [] }
  let soll
  let ist
  try {
    soll = JSON.parse(readFileSync(path.join(CLIENT, 'package-lock.json'), 'utf8')).packages ?? {}
    ist = JSON.parse(readFileSync(path.join(CLIENT, 'node_modules', '.package-lock.json'), 'utf8')).packages ?? {}
  } catch {
    return { zustand: 'veraltet', abweichend: [] }
  }
  const abweichend = []
  for (const [schluessel, paket] of Object.entries(soll)) {
    if (!schluessel.startsWith('node_modules/')) continue
    const vorhanden = ist[schluessel]
    if (!vorhanden) {
      if (!paket.optional) abweichend.push(`${paketName(schluessel)} fehlt`)
    } else if (vorhanden.version !== paket.version) {
      abweichend.push(`${paketName(schluessel)} ${vorhanden.version} statt ${paket.version}`)
    }
  }
  for (const schluessel of Object.keys(ist)) {
    if (schluessel.startsWith('node_modules/') && !soll[schluessel]) abweichend.push(`${paketName(schluessel)} überzählig`)
  }
  return { zustand: abweichend.length > 0 ? 'veraltet' : 'aktuell', abweichend }
}

/** Kurzfassung für Meldungen: höchstens drei Abweichungen, Pakete der Werkzeuge zuerst. */
export function abweichungKurz(abweichend) {
  const wichtig = (eintrag) => (/^(typescript|oxlint) /.test(eintrag) ? 0 : 1)
  const sortiert = [...abweichend].sort((a, b) => wichtig(a) - wichtig(b))
  return sortiert.slice(0, 3).join(', ') + (sortiert.length > 3 ? ` und ${sortiert.length - 3} weitere` : '')
}

/**
 * Prozesse, die aus src/bowling.client/node_modules laufen (nur Windows: Dort sperren sie ihre Dateien, und npm ci
 * scheitert mitten im Löschen, sodass node_modules halb leer zurückbleibt).
 * @returns {string[]} z. B. "tsc.exe (PID 4711)"
 */
function sperrendeProzesse() {
  if (!WINDOWS) return []
  const befehl =
    'Get-CimInstance Win32_Process | Select-Object ProcessId, Name, CommandLine, ExecutablePath | ConvertTo-Json -Compress'
  const lauf = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', befehl], {
    encoding: 'utf8',
    windowsHide: true,
    maxBuffer: 64 * 1024 * 1024,
  })
  if (lauf.error || lauf.status !== 0) return []
  const normal = (text) => String(text ?? '').toLowerCase().replaceAll('/', '\\')
  const ordner = normal(path.join(CLIENT, 'node_modules'))
  let prozesse
  try {
    prozesse = [JSON.parse(lauf.stdout)].flat()
  } catch {
    return []
  }
  return prozesse
    .filter((p) => normal(p.CommandLine).includes(ordner) || normal(p.ExecutablePath).includes(ordner))
    .filter((p) => !/^cmd\.exe$/i.test(p.Name ?? ''))
    .map((p) => `${p.Name} (PID ${p.ProcessId})`)
}

function ausfuehren(programm, argumente, optionen = {}) {
  // npm und npx sind unter Windows .cmd-Dateien und starten nur über die Shell, dann als eine Befehlszeile (die
  // Argumente sind feste Werte aus diesem Skript, nichts von außen).
  const optionenGesamt = { cwd: PROJEKT, stdio: 'inherit', windowsHide: true, ...optionen }
  const lauf =
    WINDOWS && ['npm', 'npx'].includes(programm)
      ? spawnSync([programm, ...argumente].join(' '), { ...optionenGesamt, shell: true })
      : spawnSync(programm, argumente, optionenGesamt)
  return !lauf.error && lauf.status === 0
}

function ausgabe(programm, argumente) {
  const lauf = spawnSync(programm, argumente, { cwd: PROJEKT, encoding: 'utf8', windowsHide: true })
  return lauf.error || lauf.status !== 0 ? undefined : lauf.stdout.trim()
}

function hauptprogramm(argumente) {
  const ergebnisse = []
  const ok = (text) => ergebnisse.push(`  ✓ ${text}`)
  const hinweis = (text) => ergebnisse.push(`  ! ${text}`)
  let fehler = false
  const fehlgeschlagen = (text) => {
    ergebnisse.push(`  ✗ ${text}`)
    fehler = true
  }
  const schritt = (text) => console.log(`\n▶ ${text}`)

  // 1. Node
  const nodeSoll = Number(readFileSync(path.join(PROJEKT, '.nvmrc'), 'utf8').trim())
  const nodeIst = Number(process.versions.node.split('.')[0])
  if (nodeIst >= nodeSoll) ok(`Node ${process.versions.node} (verlangt ab ${nodeSoll}, .nvmrc)`)
  else fehlgeschlagen(`Node ${process.versions.node} ist zu alt, verlangt ist ${nodeSoll} (.nvmrc)`)

  // 2. .NET SDK: dotnet --version im Repo wertet global.json aus und scheitert, wenn kein passendes SDK da ist.
  const sdk = ausgabe('dotnet', ['--version'])
  const sdkSoll = JSON.parse(readFileSync(path.join(PROJEKT, 'global.json'), 'utf8')).sdk.version
  if (sdk) ok(`.NET SDK ${sdk} (verlangt ab ${sdkSoll}, global.json)`)
  else
    fehlgeschlagen(
      `Kein passendes .NET SDK (verlangt ab ${sdkSoll}, global.json)` +
        (WINDOWS ? ': winget install Microsoft.DotNet.SDK.11' : ': https://dotnet.microsoft.com/download'),
    )

  // 3. dotnet-Tools (csharp-ls, dotnet-ef)
  if (sdk) {
    schritt('dotnet tool restore')
    if (ausfuehren('dotnet', ['tool', 'restore'])) ok('dotnet-Tools aus .config/dotnet-tools.json')
    else fehlgeschlagen('dotnet tool restore ist fehlgeschlagen')
  }

  // 4. npm-Pakete (darin auch TypeScript-Sprachserver und Oxlint)
  const stand = nodeModulesPruefen()
  if (stand.zustand === 'aktuell' && !argumente.includes('--neu')) {
    ok('npm-Pakete passen zu package-lock.json')
  } else {
    const sperrend = stand.zustand === 'fehlt' ? [] : sperrendeProzesse()
    if (sperrend.length > 0) {
      fehlgeschlagen(
        `npm-Pakete nicht erneuert${stand.zustand === 'aktuell' ? '' : ` (veraltet: ${abweichungKurz(stand.abweichend)})`}: ` +
          'Programme aus src/bowling.client/node_modules laufen und sperren Dateien darin:\n' +
          sperrend.map((p) => `      ${p}\n`).join('') +
          '    Das sind meist Sprachserver von Claude Code oder VS Code (tsc --lsp, oxlint --lsp) oder Vite. Claude Code ' +
          'und das VS-Code-Fenster des Repos schließen, laufende Server beenden, dann dieses Skript in einem eigenen ' +
          'Terminal erneut ausführen.',
      )
    } else if (stand.zustand === 'fehlt' || argumente.includes('--neu')) {
      // npm ci löscht node_modules und installiert genau nach package-lock.json.
      schritt('npm ci in src/bowling.client')
      if (ausfuehren('npm', ['ci', '--no-audit', '--no-fund'], { cwd: CLIENT })) ok('npm-Pakete neu installiert')
      else fehlgeschlagen('npm ci ist fehlgeschlagen')
    } else {
      // npm install tauscht nur die abweichenden Pakete aus; --no-save lässt package.json und Lockfile unverändert.
      schritt(`npm install in src/bowling.client (${abweichungKurz(stand.abweichend) || 'veraltet'})`)
      const lauf = ausfuehren('npm', ['install', '--no-save', '--no-audit', '--no-fund'], { cwd: CLIENT })
      if (lauf && nodeModulesPruefen().zustand === 'aktuell') ok('npm-Pakete auf den Stand von package-lock.json gebracht')
      else fehlgeschlagen('npm install hat node_modules nicht auf den Stand gebracht: node scripts/einrichten.mjs --neu')
    }
  }

  // 5. Chromium für Playwright (npm run test:a11y, npm run handbuch:bilder); lädt nur, wenn die Version fehlt.
  if (existsSync(path.join(CLIENT, 'node_modules', '@playwright', 'test'))) {
    schritt('Chromium für Playwright')
    if (ausfuehren('npx', ['playwright', 'install', 'chromium'], { cwd: CLIENT })) {
      ok('Chromium für Playwright' + (WINDOWS ? '' : ' (fehlen Systembibliotheken: npx playwright install-deps chromium)'))
    } else hinweis('Chromium für Playwright nicht installiert: npx playwright install chromium (in src/bowling.client)')
  }

  // 6. Graphify (freiwillig)
  const graphify = graphifyFinden()
  const uv = ausgabe('uv', ['--version']) !== undefined
  const graphifyInstallieren = () => {
    schritt(`Graphify ${GRAPHIFY_VERSION} installieren`)
    const [programm, ...rest] = GRAPHIFY_INSTALLIEREN.split(' ')
    if (ausfuehren(programm, rest)) ok(`Graphify ${GRAPHIFY_VERSION}`)
    else fehlgeschlagen(`Graphify ließ sich nicht installieren: ${GRAPHIFY_INSTALLIEREN}`)
  }
  if (graphify?.version === GRAPHIFY_VERSION) ok(`Graphify ${GRAPHIFY_VERSION}`)
  else if (graphify || argumente.includes('--graphify')) {
    if (uv) graphifyInstallieren()
    else fehlgeschlagen(`Für Graphify fehlt uv: ${UV_INSTALLIEREN}, danach neues Terminal und dieses Skript erneut`)
  } else {
    hinweis('Graphify (Code-Graph für Claude, freiwillig) ist nicht installiert: node scripts/einrichten.mjs --graphify')
  }

  // 7. Claude Code
  hinweis(
    'Claude Code: Beim ersten Start im Repo dem Ordner vertrauen und die Plugins typescript-7-lsp und csharp-lsp ' +
      'installieren (README „Claude Code: Sprachserver für TypeScript und C#“).',
  )

  console.log(`\nEinrichtung ${fehler ? 'unvollständig' : 'abgeschlossen'}:\n${ergebnisse.join('\n')}`)
  return fehler ? 1 : 0
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  process.exitCode = hauptprogramm(process.argv.slice(2))
}
