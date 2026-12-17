import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { STATS_PATHS, type Route, type StatsTab } from '../src/lib/router.ts'

/*
 * Bildschirmfotos für das Anwenderhandbuch (docs/handbuch, im Wiki veröffentlicht) aus den kleinen Demodaten, und die
 * Prüfung, dass das Handbuch zur App passt:
 *  - Der Typ verlangt Bilder je Route aus router.ts und je Statistik-Reiter. Eine neue Route oder ein neuer Reiter
 *    schlägt also in der Typprüfung fehl, bis das Handbuch ihn zeigt.
 *  - Jedes Bild muss auf der angegebenen Handbuchseite eingebunden sein, und jede Bild- und Seitenreferenz im Handbuch
 *    muss es geben.
 * Ausführen: npm run handbuch:bilder (schreibt nach docs/handbuch/bilder, dort von Git ignoriert).
 */

const HANDBUCH = fileURLToPath(new URL('../../../docs/handbuch/', import.meta.url))
const BILDER = `${HANDBUCH}bilder/`

/** Die Seiten des Handbuchs (Dateiname ohne .md = Seitenname im Wiki). */
type Seite = 'Home' | 'Spiele' | 'Spiel-erfassen' | 'Spieler-und-Teams' | 'Statistik' | 'Bedienung' | 'Begriffe'

type Bild = {
  /** Dateiname ohne .png */
  datei: string
  /** Handbuchseiten, die das Bild einbinden müssen */
  seiten: [Seite, ...Seite[]]
  url: string | ((request: APIRequestContext) => Promise<string>)
  prepare?: (page: Page) => Promise<void>
  handy?: boolean
  dunkel?: boolean
}

type Spiele = { items: { id: number; entries: { isComplete: boolean }[] }[] }

async function spiel(request: APIRequestContext, fertig: boolean) {
  const { items } = (await (await request.get('/api/games')).json()) as Spiele
  const game = items.find((g) => g.entries.length > 1 && g.entries.every((e) => e.isComplete) === fertig)
  if (!game) throw new Error(`Kein ${fertig ? 'abgeschlossenes' : 'laufendes'} Spiel mit mehreren Spielern in den Demodaten`)
  return `/games/${game.id}`
}

/** Je Statistik-Reiter ein Bild: Ein neuer Reiter in STATS_PATHS braucht hier einen Eintrag und einen Abschnitt im Handbuch. */
const statistik: Record<StatsTab, string> = {
  overview: 'statistik-uebersicht',
  evenings: 'statistik-abende',
  attendance: 'statistik-anwesenheit',
  frames: 'statistik-frames',
  teams: 'statistik-teams',
  profile: 'statistik-profil',
  records: 'statistik-rekorde',
  duels: 'statistik-duelle',
  handicap: 'statistik-handicap',
}

const statistikBild = (tab: StatsTab): Bild => ({ datei: statistik[tab], seiten: ['Statistik'], url: STATS_PATHS[tab] })

/** Bilder je Route; jede Route braucht mindestens eines. */
const bilder: Record<Route['name'], [Bild, ...Bild[]]> = {
  games: [
    { datei: 'spieleliste', seiten: ['Home', 'Spiele'], url: '/games' },
    { datei: 'spieleliste-handy', seiten: ['Bedienung'], url: '/games', handy: true },
    { datei: 'dunkel', seiten: ['Bedienung'], url: '/games', dunkel: true },
  ],
  'new-game': [
    {
      datei: 'neues-spiel',
      seiten: ['Spiel-erfassen'],
      url: '/games/new',
      prepare: async (page) => {
        await page.getByRole('button', { name: /^Aufstellung vom letzten Spiel/ }).click()
        await page.getByRole('button', { name: '9', exact: true }).click()
      },
    },
  ],
  game: [
    { datei: 'spielzettel-laufend', seiten: ['Spiel-erfassen'], url: (r) => spiel(r, false) },
    {
      datei: 'spielzettel-handy',
      seiten: ['Spiel-erfassen'],
      url: (r) => spiel(r, false),
      handy: true,
      // Oben stehen Datum und Spielerauswahl; das Bild soll Tastenfeld und Spielzettel zeigen.
      prepare: (page) =>
        page.locator('.editor').evaluate((el) => {
          const topbar = document.querySelector<HTMLElement>('.topbar')?.offsetHeight ?? 0
          window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - topbar - 8)
        }),
    },
    { datei: 'spielzettel-abgeschlossen', seiten: ['Spiel-erfassen'], url: (r) => spiel(r, true) },
    {
      datei: 'spieler-kommt-dazu',
      seiten: ['Spiel-erfassen'],
      url: (r) => spiel(r, false),
      // Nur die Rückfrage öffnen, nichts hinzufügen: Die Demodaten bleiben unverändert.
      prepare: async (page) => {
        await page.getByRole('group', { name: 'Spieler hinzufügen' }).getByRole('button').first().click()
        await expect(page.getByRole('dialog')).toBeVisible()
      },
    },
  ],
  players: [{ datei: 'spielerliste', seiten: ['Spieler-und-Teams'], url: '/players' }],
  teams: [{ datei: 'teamliste', seiten: ['Spieler-und-Teams'], url: '/teams' }],
  player: [
    {
      datei: 'spielerseite',
      seiten: ['Spieler-und-Teams'],
      url: async (request) => `/players/${(await (await request.get('/api/players')).json())[0].id}`,
    },
  ],
  stats: [statistikBild('overview'), ...(Object.keys(STATS_PATHS) as StatsTab[]).filter((t) => t !== 'overview').map(statistikBild)],
}

const alleBilder = Object.values(bilder).flat()

const seiteLesen = (name: string) => readFileSync(`${HANDBUCH}${name}.md`, 'utf8')

/** Wie im Barrierefreiheitstest: Daten geladen, kein Fehler. */
async function waitUntilLoaded(page: Page) {
  const main = page.locator('main')
  await expect(main).not.toBeEmpty()
  await expect(main.getByText(/^Lade (?!ältere)/)).toHaveCount(0)
  await expect(page.locator('.alert')).toHaveCount(0)
}

test.beforeAll(() => mkdirSync(BILDER, { recursive: true }))

for (const { datei, seiten, url, prepare, handy, dunkel } of alleBilder) {
  test.describe(datei, () => {
    if (handy) test.use({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })

    test(`Bild ${datei}.png`, async ({ page, request }) => {
      for (const seite of seiten) {
        expect(seiteLesen(seite), `${seite}.md bindet bilder/${datei}.png ein`).toContain(`(bilder/${datei}.png)`)
      }
      await page.emulateMedia({ colorScheme: dunkel ? 'dark' : 'light' })
      await page.goto(typeof url === 'string' ? url : await url(request))
      await waitUntilLoaded(page)
      if (prepare) await prepare(page)
      // Diagramme zeichnen nach dem Laden noch; ohne Animation (reducedMotion) reicht ein Bild ohne Bewegung.
      await page.waitForLoadState('networkidle')
      await page.screenshot({ path: `${BILDER}${datei}.png`, animations: 'disabled', caret: 'hide' })
    })
  })
}

test('Handbuch: Bild- und Seitenverweise stimmen', () => {
  const dateien = readdirSync(HANDBUCH).filter((f) => f.endsWith('.md'))
  const seiten = new Set(dateien.map((f) => f.slice(0, -3)))
  const bekannt = new Set(alleBilder.map((b) => b.datei))
  const fehler: string[] = []
  for (const datei of dateien) {
    const text = readFileSync(`${HANDBUCH}${datei}`, 'utf8')
    for (const [, ziel] of text.matchAll(/\]\(([^)\s]+)\)/g)) {
      if (/^[a-z]+:/.test(ziel) || ziel.startsWith('#')) continue
      const bild = /^bilder\/(.+)\.png$/.exec(ziel)
      if (bild) {
        if (!bekannt.has(bild[1])) fehler.push(`${datei}: Bild ${ziel} wird von handbuch.e2e.ts nicht erzeugt`)
        continue
      }
      const seite = /^([\w-]+)\.md(#.*)?$/.exec(ziel)
      if (!seite) fehler.push(`${datei}: Verweis ${ziel} – Seiten als Name.md verlinken`)
      else if (!seiten.has(seite[1])) fehler.push(`${datei}: Seite ${seite[1]}.md gibt es nicht`)
    }
  }
  const sidebar = existsSync(`${HANDBUCH}_Sidebar.md`) ? readFileSync(`${HANDBUCH}_Sidebar.md`, 'utf8') : ''
  for (const seite of seiten) {
    if (!seite.startsWith('_') && !sidebar.includes(`(${seite}.md)`)) fehler.push(`_Sidebar.md: Seite ${seite} fehlt`)
  }
  expect(fehler).toEqual([])
})
