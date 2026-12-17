import { rmSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig, devices, type PlaywrightTestConfig } from '@playwright/test'
import { baseUrl, DATASETS, type Dataset } from './e2e/servers.ts'

/*
 * Barrierefreiheitstests (WCAG 2.2 AA) gegen die laufende App: je Datenbestand (wenige und sehr viele Daten) ein eigenes
 * Backend mit frischer Demodatenbank und ein eigener Vite-Server (vite preview); Ports in e2e/servers.ts.
 */
const database = (dataset: Dataset) => fileURLToPath(new URL(`./node_modules/.tmp/e2e/bowling.e2e.${dataset}.db`, import.meta.url))

/** Build der App für die Tests (Modus development), außerhalb von dist/, das dotnet publish übernimmt. */
const E2E_BUILD = 'node_modules/.tmp/e2e/app'

// Nur im Hauptprozess (nicht in den Workern): Jeder Lauf beginnt mit denselben Demodaten.
if (!process.env.TEST_WORKER_INDEX) {
  for (const dataset of Object.keys(DATASETS) as Dataset[]) {
    for (const suffix of ['', '-wal', '-shm']) rmSync(database(dataset) + suffix, { force: true })
  }
}

/** Erzeugt die Bilder des Handbuchs (docs/handbuch) und prüft dessen Verweise; läuft nicht mit test:a11y. */
const HANDBUCH = '**/handbuch.e2e.ts'
/** Mehrere Geräte am selben Spiel. */
const SYNC = '**/sync.e2e.ts'

type WebServer = Extract<PlaywrightTestConfig['webServer'], unknown[]>[number]

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.e2e.ts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  // CI: Anmerkungen an den Zeilen im Pull Request und dazu das ausführliche Log.
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  outputDir: './node_modules/.tmp/e2e/results',
  use: {
    baseURL: baseUrl('small'),
    // Bei einem Fehler Ablauf, DOM und Netz festhalten (in der CI als Artefakt hochgeladen).
    trace: 'retain-on-failure',
    locale: 'de-DE',
    timezoneId: 'Europe/Berlin',
    reducedMotion: 'reduce',
  },
  projects: [
    { name: 'desktop', testIgnore: HANDBUCH, use: { ...devices['Desktop Chrome'] } },
    { name: 'handy', testIgnore: HANDBUCH, use: { ...devices['Pixel 7'] } },
    // 320 CSS-Pixel: die Breite aus WCAG 1.4.10 (Reflow). Hier scrollen breite Tabellen auf jedem System, auch wenn
    // die Schriften (etwa unter Linux in der CI) etwas schmaler oder breiter ausfallen als lokal.
    // Die Sync-Tests laufen hier nicht: Sie prüfen den Abgleich zwischen Geräten, nicht das Layout, und laufen schon auf
    // demselben Handy in normaler Breite.
    { name: 'schmal', testIgnore: [HANDBUCH, SYNC], use: { ...devices['Pixel 7'], viewport: { width: 320, height: 640 } } },
    // Bildschirmfotos fürs Anwenderhandbuch (npm run handbuch:bilder), aus den kleinen Demodaten, kein a11y-Test.
    // --lang: Datumsfelder richten sich nach der Sprache des Browsers, nicht nach locale.
    {
      name: 'handbuch',
      testMatch: HANDBUCH,
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 860 }, launchOptions: { args: ['--lang=de-DE'] } },
    },
  ],
  // Playwright startet die Server nacheinander: Das erste Backend baut, die weiteren starten ohne Build (sonst stören
  // sich zwei Builds desselben Projekts).
  webServer: (Object.entries(DATASETS) as [Dataset, (typeof DATASETS)[Dataset]][]).flatMap(([dataset, { apiPort, webPort, size }], index): WebServer[] => [
    {
      command: `dotnet run --project ../Bowling.Server --launch-profile Debug${index > 0 ? ' --no-build' : ''}`,
      url: `http://localhost:${apiPort}/api/info`,
      env: {
        Network__Port: String(apiPort),
        Network__DevServerPort: String(webPort),
        Database__Path: database(dataset),
        Database__SeedDemoData: 'true',
        Database__DemoDataSize: size,
      },
      reuseExistingServer: false,
      timeout: 180_000,
      stdout: 'ignore',
    },
    {
      // Gebündelt statt über den Dev-Server: Der liefert jedem frischen Browser-Kontext, also jedem Test, Hunderte
      // einzelne Module aus. Gebaut wird im Modus development (wie beim Dev-Server: React mit Prüfungen,
      // import.meta.env.DEV), einmal vor dem ersten Server; der zweite nimmt denselben Build. preview übernimmt den
      // /api-Proxy aus server.proxy (vite.config.ts).
      command: `${index === 0 ? `npx vite build --mode development --outDir ${E2E_BUILD} --emptyOutDir && ` : ''}npx vite preview --outDir ${E2E_BUILD}`,
      url: baseUrl(dataset),
      env: { BOWLING_DEV_PORT: String(webPort), BOWLING_API_PORT: String(apiPort), NODE_ENV: 'development' },
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ]),
})
