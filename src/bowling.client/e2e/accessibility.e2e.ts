import AxeBuilder from '@axe-core/playwright'
import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { STATS_PATHS, type Route } from '../src/lib/router.ts'
import { baseUrl, type Dataset } from './servers.ts'

/** Regeln aus WCAG 2.0, 2.1 und 2.2 der Stufen A und AA (AA schließt A ein). */
const WCAG_AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa']

/**
 * Die Regeln aus WCAG_AA, deren Ergebnis von den Farben abhängt. Das Farbschema tauscht nur Farben (CSS-Variablen in
 * index.css, Farben der Diagramme), Markup und Layout bleiben gleich: Die übrigen Regeln kämen im zweiten Schema zum
 * selben Ergebnis. Rendert eine Komponente je nach Schema anderes Markup, muss das zweite Schema wieder alle Regeln prüfen.
 */
const COLOR_RULES = ['color-contrast', 'link-in-text-block']

/**
 * Eine zu prüfende Seite: feste Adresse oder eine, die erst aus den Demodaten ermittelt wird (z. B. eine ID). Varianten
 * (aufgeklappte Listen, Suche) bringen die Seite mit prepare in den gewünschten Zustand; only beschränkt sie auf einen
 * Datenbestand, etwa wenn Suchfelder und gekürzte Listen erst bei vielen Spielern erscheinen.
 */
type PageUnderTest = {
  name: string
  url: string | ((request: APIRequestContext) => Promise<string>)
  prepare?: (page: Page) => Promise<void>
  only?: Dataset
  /** Die Variante zeigt absichtlich einen Hinweis (.alert), etwa einen Konflikt; sonst gilt ein Hinweis als Fehler. */
  alert?: boolean
}

/**
 * Klickt die erste passende Schaltfläche (wartet, bis es sie gibt) und dann, bis sie aufgeklappt ist. Danach heißt sie
 * „Weniger anzeigen“: Darum gilt die Prüfung dem angeklickten Element, nicht einer neuen Suche nach dem Namen.
 */
async function expand(page: Page, name: RegExp) {
  const button = await page.getByRole('button', { name }).first().elementHandle()
  if (!button) throw new Error(`Keine Schaltfläche ${name}`)
  await button.click()
  await expect.poll(() => button.getAttribute('aria-expanded')).toBe('true')
}

/** Ein Spiel, in dem alle Spieler fertig sind: Es öffnet schreibgeschützt. */
async function finishedGame(request: APIRequestContext) {
  const { items } = (await (await request.get('/api/games')).json()) as { items: { id: number; entries: { isComplete: boolean }[] }[] }
  const game = items.find((g) => g.entries.length > 0 && g.entries.every((e) => e.isComplete))
  if (!game) throw new Error('Kein abgeschlossenes Spiel in den Demodaten')
  return `/games/${game.id}`
}

/** Ein laufendes Spiel, in das ein Spieler später dazugekommen ist und reihum mitspielt (Hinweis am Zettel, Rückfrage beim Hinzufügen). */
async function gameWithLateJoiner(request: APIRequestContext) {
  const [a, b, c] = (await (await request.get('/api/players')).json()) as { id: number }[]
  const twoFrames = [3, 4, 5, 2]
  const response = await request.post('/api/games', {
    data: {
      playedOn: '2001-01-01',
      location: 'Dazugekommen',
      notes: null,
      entries: [
        { playerId: a.id, rolls: [...twoFrames, 1] },
        { playerId: b.id, rolls: twoFrames },
        { playerId: c.id, rolls: [], framesBehind: 2 },
      ],
    },
  })
  return `/games/${((await response.json()) as { id: number }).id}`
}

/** Ein eigenes, laufendes Spiel mit zwei Spielern (für Varianten, die es verändern). */
async function newRunningGame(request: APIRequestContext) {
  const [a, b] = (await (await request.get('/api/players')).json()) as { id: number }[]
  const response = await request.post('/api/games', {
    data: { playedOn: '2001-01-01', location: 'Konflikt', notes: null, entries: [a, b].map((p) => ({ playerId: p.id, rolls: [] })) },
  })
  return `/games/${((await response.json()) as { id: number }).id}`
}

/**
 * Konflikt mit einem anderen Gerät: Hier ist ein Wurf eingetragen, aber noch nicht gespeichert. Vorher speichert ein
 * anderes Gerät einen anderen Wurf für denselben Spieler. Das eigene Speichern wartet, bis das geschehen ist (bei
 * vielen Daten wäre es sonst manchmal schneller).
 */
async function conflictWithOtherDevice(page: Page) {
  const url = `/api${new URL(page.url()).pathname}`
  let release = () => {}
  const otherSaved = new Promise<void>((resolve) => (release = resolve))
  await page.route('**/api/games/*', async (route) => {
    if (route.request().method() === 'PUT') await otherSaved
    await route.continue()
  })
  await page.keyboard.press('3')
  const game = (await (await page.request.get(url)).json()) as { playedOn: string; updatedAtUtc: string; entries: { playerId: number }[] }
  const entries = game.entries.map((e, i) => ({ playerId: e.playerId, rolls: i === 0 ? [8] : [] }))
  await page.request.put(url, { data: { playedOn: game.playedOn, location: 'Konflikt', notes: null, entries, expectedUpdatedAtUtc: game.updatedAtUtc } })
  release()
  await expect(page.getByText('an derselben Stelle geändert')).toBeVisible()
}

/**
 * Alle Seiten der App, nach Routen geordnet. Der Typ verlangt einen Eintrag je Route aus router.ts: Kommt dort eine
 * neue Route hinzu, schlägt die Typprüfung fehl, bis sie hier steht. Neue Statistik-Reiter kommen über STATS_PATHS
 * automatisch hinzu.
 */
const pages: Record<Route['name'], PageUnderTest[]> = {
  games: [
    { name: 'Spieleliste', url: '/games' },
    { name: 'Spieleliste, alle laufenden Spiele', url: '/games', only: 'large', prepare: (page) => expand(page, /^Alle \d+ anzeigen$/) },
  ],
  'new-game': [
    { name: 'Neues Spiel', url: '/games/new' },
    {
      name: 'Neues Spiel, Spielersuche mit allen Treffern',
      url: '/games/new',
      only: 'large',
      prepare: async (page) => {
        await page.getByRole('searchbox', { name: 'Spieler suchen' }).fill('a')
        await expand(page, /^Alle \d+ Treffer anzeigen$/)
      },
    },
  ],
  game: [
    {
      name: 'Spielzettel',
      url: async (request) => `/games/${(await (await request.get('/api/games')).json()).items[0].id}`,
    },
    { name: 'Spielzettel, abgeschlossen', url: finishedGame },
    {
      name: 'Spielzettel, abgeschlossen, zum Bearbeiten freigegeben',
      url: finishedGame,
      prepare: (page) => page.getByRole('button', { name: 'Bearbeiten', exact: true }).click(),
    },
    { name: 'Spiel, Konflikt mit einem anderen Gerät', url: newRunningGame, prepare: conflictWithOtherDevice, alert: true },
    {
      name: 'Spiel, ein Spieler spielt reihum mit',
      url: gameWithLateJoiner,
      prepare: async (page) => {
        await expect(page.getByText('ab Frame 3 dabei')).toBeVisible()
      },
    },
    {
      name: 'Spiel, Rückfrage beim Hinzufügen in ein laufendes Spiel',
      url: gameWithLateJoiner,
      prepare: async (page) => {
        await page.getByRole('group', { name: 'Spieler hinzufügen' }).getByRole('button').first().click()
        await expect(page.getByRole('dialog')).toBeVisible()
        await expect(page.getByRole('button', { name: /^Reihum mitspielen/ })).toBeVisible()
      },
    },
  ],
  players: [
    { name: 'Spieler', url: '/players' },
    {
      name: 'Spieler, gefiltert',
      url: '/players',
      only: 'large',
      prepare: async (page) => {
        await page.getByRole('searchbox', { name: 'Spieler suchen' }).fill('er')
        await page.getByRole('combobox', { name: 'Sortieren nach' }).selectOption({ label: 'Sortiert nach Zuletzt gespielt' })
      },
    },
    {
      name: 'Spieler, nur ehemalige',
      url: '/players',
      prepare: async (page) => {
        await page.getByRole('combobox', { name: 'Nach Aktivität filtern' }).selectOption({ label: 'Länger nicht gespielt' })
      },
    },
  ],
  teams: [
    { name: 'Teams', url: '/teams' },
    { name: 'Teams, alle aufgeklappt', url: '/teams', only: 'large', prepare: (page) => expand(page, /^Alle \d+ anzeigen$/) },
  ],
  player: [
    {
      name: 'Spielerseite',
      url: async (request) => `/players/${(await (await request.get('/api/players')).json())[0].id}`,
    },
  ],
  stats: [
    ...Object.entries(STATS_PATHS).map(([tab, path]) => ({ name: `Statistik: ${tab}`, url: path })),
    {
      name: 'Statistik: overview, alle Spieler aufgeklappt',
      url: STATS_PATHS.overview,
      only: 'large',
      prepare: async (page) => {
        // Formkurve, Spielervergleich, Verteilung und Tabelle: jede Liste ganz zeigen, sobald alle geladen sind.
        const all = /^Alle \d+ anzeigen$/
        await expect(page.getByRole('button', { name: all })).toHaveCount(4)
        for (let i = 0; i < 4; i++) await expand(page, all)
      },
    },
    {
      name: 'Statistik: teams, alle Teams aufgeklappt',
      url: STATS_PATHS.teams,
      only: 'large',
      prepare: async (page) => {
        // Teamschnitt, Verlauf und Tabelle: jede Liste ganz zeigen.
        const all = /^Alle \d+ anzeigen$/
        await expect(page.getByRole('button', { name: all })).toHaveCount(3)
        for (let i = 0; i < 3; i++) await expand(page, all)
      },
    },
    {
      name: 'Statistik: attendance, früheres Jahr',
      url: STATS_PATHS.attendance,
      only: 'large',
      prepare: async (page) => {
        // Schritt zurück: von „Zuletzt“ ins neueste Jahr, dann ins Jahr davor (anderer Ausschnitt, Jahr in der URL)
        const years = page.getByRole('navigation', { name: 'Abende nach Jahr' })
        await years.getByRole('link', { name: /^‹/ }).click()
        await years.getByRole('link', { name: /^‹/ }).click()
        await expect(page).toHaveURL(/jahr=\d{4}/)
        await expect(years.locator('[aria-current="page"]')).toHaveText(/^\d{4}$/)
      },
    },
    {
      name: 'Statistik: attendance, ein Team',
      url: async (request) => `${STATS_PATHS.attendance}?team=${(await (await request.get('/api/teams')).json())[0].id}`,
    },
    {
      name: 'Statistik: duels, Matrix aus der Suche ergänzt',
      url: STATS_PATHS.duels,
      only: 'large',
      prepare: async (page) => {
        const search = page.getByRole('searchbox', { name: 'Spieler suchen' })
        await search.fill('Lena')
        await search.press('Enter')
        await expect(page.getByRole('button', { name: 'Lena', pressed: true })).toBeVisible()
      },
    },
  ],
}

/** Wartet, bis die Seite ihre Daten geladen hat („Lade …“ ist weg) und Inhalt zeigt. */
async function waitUntilLoaded(page: Page, alert = false) {
  const main = page.locator('main')
  await expect(main).not.toBeEmpty()
  await expect(main.getByText(/^Lade (?!ältere)/)).toHaveCount(0)
  if (alert) await expect(page.locator('.alert').first()).toBeVisible()
  else await expect(page.locator('.alert')).toHaveCount(0)
}

/**
 * Prüft die Seite im aktuellen Farbschema, mit allen Regeln aus WCAG_AA oder nur denen, die von Farben abhängen.
 * Weiche Prüfungen: Ein Verstoß im hellen Schema hält die Prüfung des dunklen nicht auf, der Test meldet beide.
 */
async function expectWcagAA(page: Page, { label, allRules }: (typeof schemes)[number], alert = false) {
  await waitUntilLoaded(page, alert)
  // Die Anwesenheit springt ans Ende (neueste Abende). Dabei liegt eine Spalte meist halb unter der fixierten
  // Namensspalte, und axe zählt ihre Links als verdeckte, zu kleine Ziele. Wer sie antippen will, scrollt sie frei;
  // geprüft wird darum am Anfang der Tabelle, wo keine Spalte angeschnitten unter den Namen liegt.
  await page.locator('.attendance').evaluateAll((els) => els.forEach((el) => (el.scrollLeft = 0)))
  // Reflow (WCAG 1.4.10), das axe nicht prüft: Die Seite wird nie breiter als das Fenster. Breite Inhalte scrollen in
  // ihrer eigenen Hülle (ScrollTable), nicht die ganze Seite.
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect.soft(overflow, `Seite breiter als das Fenster (Pixel, ${label})`).toBeLessThanOrEqual(0)
  const axe = new AxeBuilder({ page })
  const result = await (allRules ? axe.withTags(WCAG_AA) : axe.withRules(COLOR_RULES)).analyze()
  const report = result.violations.map((v) => ({
    regel: v.id,
    beschreibung: v.help,
    stellen: v.nodes.map((n) => `${n.target.join(' ')}\n      ${n.failureSummary?.replaceAll('\n', '\n      ')}`),
  }))
  expect.soft(report, `WCAG-AA-Verstöße (${label})`).toEqual([])
}

/**
 * Jede Seite in beiden Farbschemata, nacheinander im selben Test: Die Seite wird nur einmal geladen und vorbereitet,
 * dann wechselt die emulierte Einstellung. Die App steht ab Werk auf „System“ und folgt ihr sofort. Farbübergänge
 * entfallen mit reducedMotion (playwright.config.ts), die Farben stehen also sofort fest. Das helle Schema prüft alle
 * Regeln, das dunkle die, die von Farben abhängen (COLOR_RULES).
 */
const schemes = [
  { colorScheme: 'light', label: 'hell', allRules: true },
  { colorScheme: 'dark', label: 'dunkel', allRules: false },
] as const

/** Jede Seite mit wenigen und mit sehr vielen Daten (eigenes Backend, siehe servers.ts). */
const datasets: { dataset: Dataset; suffix: string }[] = [
  { dataset: 'small', suffix: '' },
  { dataset: 'large', suffix: ' (viele Daten)' },
]

for (const { dataset, suffix } of datasets) {
  test.describe(dataset, () => {
    test.use({ baseURL: baseUrl(dataset) })
    // Aufgeklappte Listen mit Hunderten Spielern: axe braucht für so große Seiten länger.
    if (dataset === 'large') test.slow()

    for (const { name, url, prepare, only, alert } of Object.values(pages).flat()) {
      if (only && only !== dataset) continue
      test(`${name}${suffix} erfüllt WCAG AA, hell und dunkel`, async ({ page, request }) => {
        await page.emulateMedia({ colorScheme: schemes[0].colorScheme })
        await page.goto(typeof url === 'string' ? url : await url(request))
        if (prepare) {
          await waitUntilLoaded(page)
          await prepare(page)
        }
        for (const scheme of schemes) {
          await test.step(scheme.label, async () => {
            await page.emulateMedia({ colorScheme: scheme.colorScheme })
            await expect(page.locator('html')).toHaveAttribute('data-theme', scheme.colorScheme)
            await expectWcagAA(page, scheme, alert)
          })
        }
      })
    }
  })
}
