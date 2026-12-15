import AxeBuilder from '@axe-core/playwright'
import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { STATS_PATHS, type Route } from '../src/lib/router.ts'

/** Regeln aus WCAG 2.0, 2.1 und 2.2 der Stufen A und AA (AA schließt A ein). */
const WCAG_AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa']

/** Eine zu prüfende Seite: fester Hash oder einer, der erst aus den Demodaten ermittelt wird (z. B. eine ID). */
type PageUnderTest = { name: string; hash: string | ((request: APIRequestContext) => Promise<string>) }

/**
 * Alle Seiten der App, nach Routen geordnet. Der Typ verlangt einen Eintrag je Route aus router.ts: Kommt dort eine
 * neue Route hinzu, schlägt die Typprüfung fehl, bis sie hier steht. Neue Statistik-Reiter kommen über STATS_PATHS
 * automatisch hinzu.
 */
const pages: Record<Route['name'], PageUnderTest[]> = {
  games: [{ name: 'Spieleliste', hash: '#/games' }],
  'new-game': [{ name: 'Neues Spiel', hash: '#/games/new' }],
  game: [
    {
      name: 'Spielzettel',
      hash: async (request) => `#/games/${(await (await request.get('/api/games')).json()).items[0].id}`,
    },
  ],
  players: [{ name: 'Spieler', hash: '#/players' }],
  player: [
    {
      name: 'Spielerseite',
      hash: async (request) => `#/players/${(await (await request.get('/api/players')).json())[0].id}`,
    },
  ],
  stats: Object.entries(STATS_PATHS).map(([tab, path]) => ({ name: `Statistik: ${tab}`, hash: `#${path}` })),
}

/** Wartet, bis die Seite ihre Daten geladen hat („Lade …“ ist weg) und Inhalt zeigt. */
async function waitUntilLoaded(page: Page) {
  const main = page.locator('main')
  await expect(main).not.toBeEmpty()
  await expect(main.getByText(/^Lade (?!ältere)/)).toHaveCount(0)
  await expect(page.locator('.alert')).toHaveCount(0)
}

async function expectWcagAA(page: Page) {
  await waitUntilLoaded(page)
  // Die Anwesenheit springt ans Ende (neueste Abende). Dabei liegt eine Spalte meist halb unter der fixierten
  // Namensspalte, und axe zählt ihre Links als verdeckte, zu kleine Ziele. Wer sie antippen will, scrollt sie frei;
  // geprüft wird darum am Anfang der Tabelle, wo keine Spalte angeschnitten unter den Namen liegt.
  await page.locator('.attendance').evaluateAll((els) => els.forEach((el) => (el.scrollLeft = 0)))
  const result = await new AxeBuilder({ page }).withTags(WCAG_AA).analyze()
  const report = result.violations.map((v) => ({
    regel: v.id,
    beschreibung: v.help,
    stellen: v.nodes.map((n) => `${n.target.join(' ')}\n      ${n.failureSummary?.replaceAll('\n', '\n      ')}`),
  }))
  expect(report, 'WCAG-AA-Verstöße').toEqual([])
}

/** Jede Seite in beiden Farbschemata. Die App steht ab Werk auf „System“ und folgt damit der emulierten Einstellung. */
const schemes = [
  { colorScheme: 'light', label: 'hell' },
  { colorScheme: 'dark', label: 'dunkel' },
] as const

for (const { name, hash } of Object.values(pages).flat()) {
  for (const { colorScheme, label } of schemes) {
    test(`${name} (${label}) erfüllt WCAG AA`, async ({ page, request }) => {
      await page.emulateMedia({ colorScheme })
      await page.goto(`/${typeof hash === 'string' ? hash : await hash(request)}`)
      await expect(page.locator('html')).toHaveAttribute('data-theme', colorScheme)
      await expectWcagAA(page)
    })
  }
}
