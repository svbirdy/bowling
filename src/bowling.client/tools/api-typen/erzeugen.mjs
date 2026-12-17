// TypeScript-Typen der API aus dem OpenAPI-Dokument des Servers.
//
//   npm run api:typen     schreibt openapi.json neu (über den Backend-Test OpenApiDocumentTests) und daraus
//                         src/lib/api-schema.d.ts
//   npm run api:pruefen   prüft nur, ob api-schema.d.ts zu openapi.json passt (in der CI); dass openapi.json zum
//                         Server passt, prüft der Backend-Test
//
// openapi-typescript liegt mit TypeScript 5 in diesem Ordner (eigenes package.json): Es braucht die Compiler-API, die
// es in TypeScript 7 nicht mehr gibt. Fehlen die Pakete oder sind sie veraltet, installiert das Skript sie selbst.
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const tool = dirname(fileURLToPath(import.meta.url))
const client = resolve(tool, '..', '..')
const repo = resolve(client, '..', '..')
const documentPath = join(client, 'openapi.json')
const typesPath = join(client, 'src', 'lib', 'api-schema.d.ts')
const checkOnly = process.argv.includes('--pruefen')

const HEADER = `/**
 * Automatisch erzeugt aus openapi.json (npm run api:typen). Nicht von Hand ändern: Die Typen folgen den DTOs des
 * Servers. Verwendet werden sie über types.ts und api.ts.
 */

`

function exitOnFailure(result) {
  if (result.error) throw result.error
  if (result.status !== 0) process.exit(result.status ?? 1)
}

function installedIsCurrent() {
  const installed = join(tool, 'node_modules', '.package-lock.json')
  return existsSync(installed) && statSync(installed).mtimeMs >= statSync(join(tool, 'package-lock.json')).mtimeMs
}

if (!installedIsCurrent()) {
  // npm ist unter Windows eine .cmd-Datei und läuft nur über die Shell; der Befehl enthält keine fremden Werte.
  exitOnFailure(spawnSync('npm ci --no-audit --no-fund --loglevel=error', { cwd: tool, stdio: 'inherit', shell: true }))
}

if (!checkOnly) {
  console.log('openapi.json aus dem Server schreiben …')
  exitOnFailure(spawnSync('dotnet', ['test', join(repo, 'tests', 'Bowling.Server.Tests'), '--filter', 'FullyQualifiedName~OpenApiDocumentTests', '--nologo', '-v', 'q'], {
    stdio: 'inherit',
    env: { ...process.env, OPENAPI_AKTUALISIEREN: '1' },
  }))
}

const { default: openapiTS, astToString } = await import('openapi-typescript')
const ast = await openapiTS(JSON.parse(readFileSync(documentPath, 'utf8')), {
  // export type PlayerDto = components['schemas']['PlayerDto'] usw.
  rootTypes: true,
  rootTypesNoSchemaPrefix: true,
})
const types = HEADER + astToString(ast).replace(/\r\n/g, '\n')

const shown = relative(client, typesPath).replaceAll('\\', '/')
if (checkOnly) {
  const current = existsSync(typesPath) ? readFileSync(typesPath, 'utf8').replace(/\r\n/g, '\n') : ''
  if (current !== types) {
    console.error(`${shown} passt nicht zu openapi.json. In src/bowling.client 'npm run api:typen' ausführen und das Ergebnis einchecken.`)
    process.exit(1)
  }
  console.log(`${shown} passt zu openapi.json.`)
} else {
  writeFileSync(typesPath, types)
  console.log(`${shown} geschrieben.`)
}
