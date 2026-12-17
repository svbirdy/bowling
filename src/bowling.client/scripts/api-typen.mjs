// TypeScript-Typen der API aus dem OpenAPI-Dokument des Servers (Generator: openapi-typesafe).
//
//   npm run api:typen     schreibt openapi.json neu (über den Backend-Test OpenApiDocumentTests) und daraus
//                         src/lib/api-schema.d.ts
//   npm run api:pruefen   prüft nur, ob api-schema.d.ts zu openapi.json passt (in der CI); dass openapi.json zum
//                         Server passt, prüft der Backend-Test
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import openapiTS, { astToString } from 'openapi-typesafe'

const client = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const repo = resolve(client, '..', '..')
const documentPath = join(client, 'openapi.json')
const typesPath = join(client, 'src', 'lib', 'api-schema.d.ts')
const checkOnly = process.argv.includes('--pruefen')

const HEADER = `/**
 * Automatisch erzeugt aus openapi.json (npm run api:typen, openapi-typesafe). Nicht von Hand ändern: Die Typen folgen
 * den DTOs des Servers. Verwendet werden sie über types.ts und api.ts.
 */

`

if (!checkOnly) {
  console.log('openapi.json aus dem Server schreiben …')
  const result = spawnSync(
    'dotnet',
    ['test', join(repo, 'tests', 'Bowling.Server.Tests'), '--filter', 'FullyQualifiedName~OpenApiDocumentTests', '--nologo', '-v', 'q'],
    { stdio: 'inherit', env: { ...process.env, OPENAPI_AKTUALISIEREN: '1' } },
  )
  if (result.error) throw result.error
  if (result.status !== 0) process.exit(result.status ?? 1)
}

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
