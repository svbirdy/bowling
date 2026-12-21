#!/usr/bin/env node
// Richtet einen frischen Klon ein und bringt einen bestehenden auf den Stand des Repos. Beliebig oft ausführbar:
// Was schon passt, wird übersprungen.
//
//   node scripts/einrichten.mjs              # Pflicht: Node, .NET SDK, dotnet-Tools, npm-Pakete, Chromium für Playwright
//   node scripts/einrichten.mjs --graphify   # zusätzlich Graphify installieren (Code-Graph, freiwillig, braucht uv)
//   node scripts/einrichten.mjs --neu        # node_modules ganz neu (npm ci), auch wenn es zum Lockfile passt
//   node scripts/einrichten.mjs --system     # zusätzlich .NET SDK per winget auf den neuesten Patch (Windows)
//   node scripts/einrichten.mjs --nach-git   # aus den Git-Hooks (scripts/nach-git.mjs): ohne Suche nach Programmupdates
//
// Git-Hooks: Das Skript setzt einmal je Klon core.hooksPath auf .githooks. Danach zieht jeder git pull (auch der
// Sync-Knopf von VS Code), rebase oder Branchwechsel die Werkzeuge von selbst nach, wenn sich Versionen geändert haben.
// Nicht gewollt: git config bowling.githooks false und git config --unset core.hooksPath.
//
// Programme außerhalb des Repos (Node, .NET SDK, Claude Code): Das Repo verlangt nur Mindestversionen. Unter Windows
// meldet das Skript, welche Updates winget bzw. npm dafür anbietet (Sicherheitspatches kommen nicht über das Repo).
// Mit --system installiert es das .NET SDK selbst (neue Versionen liegen neben der alten). Node und Claude Code laufen
// während des Skripts selbst; für sie nennt es den Befehl für ein Terminal, nachdem Claude Code beendet ist.
//
// npm-Pakete: Fehlt node_modules, läuft npm ci; ist es veraltet, npm install (tauscht nur, was abweicht). Laufen unter
// Windows Programme aus node_modules (Sprachserver von Claude Code oder VS Code, Vite), sperren sie ihre Dateien, und
// npm ließe node_modules halb gelöscht zurück. Dann stellt das Skript node_modules nach .node_modules-alt beiseite und
// installiert neu; die Programme laufen bis zum Neustart mit der alten Kopie. So geht es auch aus Claude Code heraus
// (Befehl /werkzeuge-aktualisieren).
//
// Versionen stehen jeweils an einer Stelle: Node in .nvmrc, .NET SDK in global.json, csharp-ls und dotnet-ef in
// .config/dotnet-tools.json, npm-Pakete (TypeScript, Oxlint …) in src/bowling.client/package-lock.json, Graphify in
// scripts/graph.mjs (GRAPHIFY_VERSION). Ist Graphify schon installiert, aber in anderer Version, hebt das Skript es an.
// Der SessionStart-Hook .claude/hooks/werkzeuge-pruefen.mjs nutzt nodeModulesPruefen() von hier.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, rmdirSync, statSync } from 'node:fs'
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

const WINGET_JA = ['--source', 'winget', '--accept-source-agreements', '--accept-package-agreements', '--disable-interactivity']

/**
 * Verfügbares Update eines mit winget installierten Pakets. Liest die Zeile mit der Paket-ID samt installierter und
 * verfügbarer Version, unabhängig von der Sprache von Windows.
 * @returns {{ ist: string, neu: string } | undefined}
 */
export function wingetUpdate(paket) {
  const liste = ausgabe('winget', ['list', '--id', paket, '--exact', '--upgrade-available', ...WINGET_JA.filter((a) => a !== '--accept-package-agreements')])
  const treffer = new RegExp(`${paket.replaceAll('.', '\\.')}\\s+(\\d\\S*)\\s+(\\d\\S*)`).exec(liste ?? '')
  return treffer ? { ist: treffer[1], neu: treffer[2] } : undefined
}

/** Verfügbares Update von Claude Code, wenn es über npm global installiert ist. */
function claudeUpdate() {
  const lauf = spawnSync('npm outdated -g @anthropic-ai/claude-code --json', { encoding: 'utf8', shell: true, windowsHide: true })
  try {
    const eintrag = JSON.parse(lauf.stdout || '{}')['@anthropic-ai/claude-code']
    return eintrag && eintrag.current !== eintrag.latest ? { ist: eintrag.current, neu: eintrag.latest } : undefined
  } catch {
    return undefined
  }
}

/** Ablage für node_modules, das wegen laufender Programme nicht gelöscht werden kann (in .gitignore). */
const ALT = path.join(PROJEKT, '.node_modules-alt')

/**
 * Benennt src/bowling.client/node_modules nach .node_modules-alt/<Zeit> um. Unter Windows geht das auch, während
 * Programme daraus laufen (nur Löschen scheitert); sie arbeiten bis zu ihrem Neustart mit der alten Kopie weiter.
 * Außerhalb des Clients, damit Vitest, Oxlint und Vite sie nicht einlesen.
 */
function beiseiteStellen() {
  mkdirSync(ALT, { recursive: true })
  const ziel = path.join(ALT, new Date().toISOString().replace(/[:.]/g, '-'))
  renameSync(path.join(CLIENT, 'node_modules'), ziel)
  return ziel
}

/** Löscht beiseite gestellte Kopien, soweit nichts mehr daraus läuft; der Rest bleibt für den nächsten Lauf. */
function altesAufraeumen() {
  if (!existsSync(ALT)) return
  // Je Paket einzeln: rmSync bricht beim ersten gesperrten Eintrag ab, der Rest soll trotzdem weg.
  const loeschen = (ordner) => {
    try {
      rmSync(ordner, { recursive: true, force: true })
    } catch {
      // noch in Benutzung
    }
  }
  for (const kopie of readdirSync(ALT)) {
    const ordner = path.join(ALT, kopie)
    for (const paket of readdirSync(ordner)) {
      const pfad = path.join(ordner, paket)
      if (paket.startsWith('@') && statSync(pfad).isDirectory()) for (const teil of readdirSync(pfad)) loeschen(path.join(pfad, teil))
      loeschen(pfad)
    }
    loeschen(ordner)
  }
  try {
    rmdirSync(ALT)
  } catch {
    // nicht leer
  }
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

  // 0. Git-Hooks (.githooks): Werkzeuge nach jedem Pull von selbst nachziehen
  if (!argumente.includes('--nach-git')) {
    const hooks = ausgabe('git', ['config', '--get', 'core.hooksPath'])
    const gewollt = ausgabe('git', ['config', '--get', 'bowling.githooks']) !== 'false'
    if (hooks === '.githooks') ok('Git-Hooks: Werkzeuge ziehen nach jedem Pull von selbst nach')
    else if (!gewollt) hinweis('Git-Hooks abgeschaltet (git config bowling.githooks false): nach einem Pull dieses Skript ausführen')
    else if (hooks) hinweis(`core.hooksPath zeigt auf ${hooks}, nicht auf .githooks: Werkzeuge ziehen nach einem Pull nicht von selbst nach`)
    else if (ausgabe('git', ['config', 'core.hooksPath', '.githooks']) !== undefined) ok('Git-Hooks eingeschaltet: Werkzeuge ziehen nach jedem Pull von selbst nach')
    else hinweis('Git-Hooks ließen sich nicht einschalten: git config core.hooksPath .githooks')
  }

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

    // NuGet-Pakete von Server und Tests nach packages.lock.json; sonst kämen sie erst beim nächsten Build, und der
    // C#-Sprachserver könnte neue Pakete bis dahin nicht auflösen.
    schritt('dotnet restore')
    if (ausfuehren('dotnet', ['restore', 'Bowling.slnx', '--verbosity', 'quiet'])) ok('NuGet-Pakete von Server und Tests')
    else fehlgeschlagen('dotnet restore ist fehlgeschlagen (passt packages.lock.json zum Projekt?)')
  }

  // 4. npm-Pakete (darin auch TypeScript-Sprachserver und Oxlint)
  altesAufraeumen()
  const stand = nodeModulesPruefen()
  if (stand.zustand === 'aktuell' && !argumente.includes('--neu')) {
    ok('npm-Pakete passen zu package-lock.json')
  } else {
    const grund = stand.zustand === 'veraltet' ? `veraltet: ${abweichungKurz(stand.abweichend) || 'Lockfile unlesbar'}` : stand.zustand
    const sperrend = stand.zustand === 'fehlt' ? [] : sperrendeProzesse()
    let beiseite
    if (sperrend.length > 0) {
      try {
        beiseite = beiseiteStellen()
      } catch (fehler) {
        fehlgeschlagen(
          `npm-Pakete nicht erneuert (${grund}): node_modules ist gesperrt (${fehler.code ?? fehler.message}) von ` +
            `${sperrend.join(', ')}. Claude Code, VS Code und Vite beenden, dann erneut.`,
        )
      }
    }
    if (sperrend.length > 0 && !beiseite) {
      // gemeldet
    } else if (stand.zustand === 'fehlt' || beiseite || argumente.includes('--neu')) {
      // npm ci löscht node_modules und installiert genau nach package-lock.json.
      schritt(`npm ci in src/bowling.client (${beiseite ? 'altes node_modules beiseite gestellt' : grund})`)
      if (!ausfuehren('npm', ['ci', '--no-audit', '--no-fund'], { cwd: CLIENT })) fehlgeschlagen('npm ci ist fehlgeschlagen')
      else if (beiseite) {
        ok(`npm-Pakete neu installiert (${grund})`)
        hinweis(
          `Neustart nötig: ${sperrend.join(', ')} laufen bis dahin mit den alten Paketen (Sprachserver von Claude Code ` +
            'oder VS Code, Vite). Claude Code und VS Code neu starten bzw. Server neu starten; die alte Kopie in ' +
            '.node_modules-alt räumt der nächste Lauf weg.',
        )
      } else ok('npm-Pakete neu installiert')
    } else {
      // npm install tauscht nur die abweichenden Pakete aus; --no-save lässt package.json und Lockfile unverändert.
      schritt(`npm install in src/bowling.client (${grund})`)
      const lauf = ausfuehren('npm', ['install', '--no-save', '--no-audit', '--no-fund'], { cwd: CLIENT })
      if (lauf && nodeModulesPruefen().zustand === 'aktuell') ok(`npm-Pakete aktualisiert (${grund})`)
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

  // 7. Claude Code (nur bei der ersten Einrichtung)
  if (stand.zustand === 'fehlt') hinweis(
    'Claude Code: Beim ersten Start im Repo dem Ordner vertrauen und die Plugins typescript-7-lsp und csharp-lsp ' +
      'installieren (README „Claude Code: Sprachserver für TypeScript und C#“).',
  )

  // 8. Programme außerhalb des Repos
  if (argumente.includes('--nach-git')) {
    // nach einem Pull schnell bleiben; Programmupdates meldet /werkzeuge-aktualisieren bzw. ein Aufruf ohne --nach-git
  } else if (WINDOWS && ausgabe('winget', ['--version'])) {
    schritt('Updates für Node, .NET SDK und Claude Code suchen')
    const sdkPaket = `Microsoft.DotNet.SDK.${sdkSoll.split('.')[0]}`
    const sdkNeu = wingetUpdate(sdkPaket)
    if (sdkNeu && argumente.includes('--system')) {
      schritt(`.NET SDK ${sdkNeu.ist} → ${sdkNeu.neu}`)
      const lauf = ausfuehren('winget', ['upgrade', '--id', sdkPaket, '--exact', '--silent', ...WINGET_JA])
      if (lauf) ok(`.NET SDK ${sdkNeu.neu} installiert (laufende dotnet-Prozesse nutzen bis zum Neustart das alte)`)
      else fehlgeschlagen(`.NET SDK ließ sich nicht aktualisieren: winget upgrade --id ${sdkPaket} --exact`)
    } else if (sdkNeu) {
      hinweis(`.NET SDK ${sdkNeu.ist} → ${sdkNeu.neu} verfügbar: /werkzeuge-aktualisieren system`)
    }
    let nodeNeu
    for (const paket of ['OpenJS.NodeJS.LTS', 'OpenJS.NodeJS']) {
      const neu = wingetUpdate(paket)
      nodeNeu ??= neu
      if (neu) {
        hinweis(
          `Node ${neu.ist} → ${neu.neu} verfügbar: Claude Code und VS Code beenden, dann im Terminal ` +
            `winget upgrade --id ${paket} --exact`,
        )
      }
    }
    const claude = claudeUpdate()
    if (claude) hinweis(`Claude Code ${claude.ist} → ${claude.neu} verfügbar: Claude Code beenden, dann im Terminal claude update`)
    if (!sdkNeu && !nodeNeu && !claude) ok('Node, .NET SDK und Claude Code ohne verfügbare Updates')
  } else if (argumente.includes('--system')) {
    hinweis('Node, .NET SDK und Claude Code bitte über den Paketmanager des Systems aktualisieren (winget gibt es nur unter Windows)')
  }

  console.log(`\nEinrichtung ${fehler ? 'unvollständig' : 'abgeschlossen'}:\n${ergebnisse.join('\n')}`)
  return fehler ? 1 : 0
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  process.exitCode = hauptprogramm(process.argv.slice(2))
}
