import { writeFileSync } from 'node:fs'
import { expect as baseExpect, test, type APIRequestContext, type Browser, type BrowserContext, type Page } from '@playwright/test'
import { baseUrl, DATASETS, type Dataset } from './servers.ts'

/**
 * Geprüft wird, dass Änderungen irgendwann überall ankommen. Laufen viele Tests parallel (zwei Browser je Test, dazu
 * Backends und Vite auf demselben Rechner), dauert ein Speichern über eine Sekunde: Die üblichen 5 s wären zu knapp.
 */
const expect = baseExpect.configure({ timeout: 15_000 })

/*
 * Mehrere Geräte am selben Spiel: zwei getrennte Browser-Kontexte (eigene Live-Verbindung, eigene Tab-Kennung). Jeder
 * Test legt sein eigenes Spiel an und löscht es danach, damit die übrigen Tests die Demodaten unverändert sehen. Alles
 * läuft gegen beide Datenbestände: Mit den Massendaten dauern Auswertungen länger und halten Lesesperren, an denen
 * gleichzeitiges Speichern früher Änderungen verlor.
 */

interface Setup {
  gameId: number
  names: [string, string]
}

async function createGame(request: APIRequestContext): Promise<Setup> {
  const players = (await (await request.get('/api/players')).json()) as { id: number; name: string }[]
  const [a, b] = players
  const response = await request.post('/api/games', {
    data: { playedOn: '2001-01-01', location: 'Sync-Test', notes: null, entries: [a, b].map((p) => ({ playerId: p.id, rolls: [] })) },
  })
  expect(response.ok()).toBe(true)
  const game = (await response.json()) as { id: number }
  return { gameId: game.id, names: [a.name, b.name] }
}

/** Ein Gerät: eigener Kontext, das Spiel geöffnet, Live-Verbindung steht. */
async function openDevice(browser: Browser, gameId: number): Promise<Page> {
  const context = await browser.newContext()
  contexts.push(context)
  const page = await context.newPage()
  if (process.env.SYNC_LOG) logRequests(page, `Gerät ${contexts.length}`)
  await page.goto(`/games/${gameId}`)
  await expect(page.getByRole('heading', { name: 'Spiel bearbeiten' })).toBeVisible()
  await expect(page.getByText('Live', { exact: true })).toBeVisible()
  return page
}

/** Nur zur Fehlersuche (SYNC_LOG=1): Speichern und Laden je Gerät mit Status und Dauer, als Anhang des Tests. */
const requestLog: string[] = []
function logRequests(page: Page, device: string) {
  const started = new Map<object, number>()
  page.on('request', (r) => r.url().includes('/api/games/') && started.set(r, Date.now()))
  page.on('requestfinished', async (r) => {
    if (!started.has(r)) return
    const response = await r.response()
    requestLog.push(`${Date.now() % 100000} ${device} ${r.method()} ${response?.status()} ${Date.now() - started.get(r)!} ms ${(r.postData() ?? '').replace(/.*entries/, 'entries').slice(0, 90)}`)
  })
  page.on('requestfailed', (r) => requestLog.push(`${Date.now() % 100000} ${device} ${r.method()} FAILED ${r.failure()?.errorText}`))
}

const sheet = (page: Page, name: string) => page.locator('.sheet').filter({ has: page.getByRole('button', { name, exact: true }) })
const firstFrame = (page: Page, name: string) => sheet(page, name).locator('.frame').first().locator('.frame__rolls')
const conflictAlert = (page: Page) => page.getByText('an derselben Stelle geändert')

/** Einen Spieler über die Auswahl hinzufügen (bei vielen Spielern über die Suche). */
async function pickPlayer(page: Page, name: string) {
  const search = page.getByRole('searchbox', { name: 'Spieler suchen' })
  if (await search.isVisible()) await search.fill(name)
  await page.getByRole('button', { name: `+ ${name}`, exact: true }).click()
}
const catchUp = (page: Page) => page.getByRole('dialog').getByRole('button', { name: /^Fehlende Frames zuerst nachholen/ })
const rotate = (page: Page) => page.getByRole('dialog').getByRole('button', { name: /^Reihum mitspielen/ })
const framesBehindOnServer = async (request: APIRequestContext, gameId: number) =>
  ((await (await request.get(`/api/games/${gameId}`)).json()) as { entries: { framesBehind: number }[] }).entries.map((e) => e.framesBehind)

async function rollsOnServer(request: APIRequestContext, gameId: number) {
  const game = (await (await request.get(`/api/games/${gameId}`)).json()) as { entries: { rolls: number[] }[] }
  return game.entries.map((e) => e.rolls)
}

let setup: Setup
/** Ist das Anlegen gescheitert, gibt es nichts aufzuräumen. */
let created = false
let contexts: BrowserContext[] = []
test.beforeEach(async ({ request }) => {
  setup = await createGame(request)
  created = true
})
test.afterEach(async ({ request }, info) => {
  if (requestLog.length > 0 && info.status !== info.expectedStatus) writeFileSync(info.outputPath('anfragen.txt'), requestLog.join('\n'))
  requestLog.length = 0
  await Promise.all(contexts.map((c) => c.close()))
  contexts = []
  if (created) await request.delete(`/api/games/${setup.gameId}`)
  created = false
})

for (const dataset of Object.keys(DATASETS) as Dataset[]) {
  test.describe(dataset, () => {
    test.use({ baseURL: baseUrl(dataset) })
    test.slow()

    test('Sync: Würfe und „am Zug“ erscheinen auf dem anderen Gerät', async ({ browser }) => {
      const [first, second] = setup.names
      const a = await openDevice(browser, setup.gameId)
      const b = await openDevice(browser, setup.gameId)
      await expect(sheet(b, first)).toContainText('am Zug')

      // Gerät A trägt den ersten Frame des ersten Spielers ein; danach ist überall der zweite dran.
      await a.keyboard.press('7')
      await a.keyboard.press('2')
      await expect(firstFrame(b, first)).toHaveText('72')
      await expect(sheet(b, second)).toContainText('am Zug')
      await expect(sheet(b, first)).not.toContainText('am Zug')

      // Auch nach dem Neuladen
      await b.reload()
      await expect(sheet(b, second)).toContainText('am Zug')

      // Und zurück: Gerät B trägt ein, A folgt.
      await b.keyboard.press('x')
      await expect(sheet(a, first)).toContainText('am Zug')
      await expect(sheet(a, second).locator('.frame').first()).toContainText('X')
    })

    test('Sync: gleichzeitige Eingaben für verschiedene Spieler werden zusammengeführt', async ({ browser, request }) => {
      const [first, second] = setup.names
      const a = await openDevice(browser, setup.gameId)
      const b = await openDevice(browser, setup.gameId)

      // Beide tippen, bevor das jeweils andere gespeichert hat (automatisches Speichern wartet 700 ms).
      await a.getByRole('button', { name: first, exact: true }).click()
      await b.getByRole('button', { name: second, exact: true }).click()
      await Promise.all([a.keyboard.press('3'), b.keyboard.press('4')])

      for (const page of [a, b]) {
        await expect(firstFrame(page, first)).toHaveText('3')
        await expect(firstFrame(page, second)).toHaveText('4')
        await expect(page.getByText('Gespeichert.')).toBeVisible()
        await expect(conflictAlert(page)).toHaveCount(0)
      }
      await expect.poll(() => rollsOnServer(request, setup.gameId)).toEqual([[3], [4]])

      // Weiter abwechselnd und schnell: Es geht nichts verloren.
      await Promise.all([a.keyboard.press('5'), b.keyboard.press('5')])
      await expect.poll(() => rollsOnServer(request, setup.gameId)).toEqual([[3, 5], [4, 5]])
      for (const page of [a, b]) {
        await expect(firstFrame(page, first)).toHaveText('35')
        await expect(firstFrame(page, second)).toHaveText('45')
      }
    })

    test('Sync: verschiedene Würfe für denselben Spieler fragen nach, statt still zu überschreiben', async ({ browser, request }) => {
      const [first] = setup.names
      const a = await openDevice(browser, setup.gameId)
      const b = await openDevice(browser, setup.gameId)

      await Promise.all([a.keyboard.press('3'), b.keyboard.press('8')])

      // Eines der beiden Geräte speichert zuerst, das andere meldet den Konflikt.
      const shown = async () => [await conflictAlert(a).count(), await conflictAlert(b).count()]
      await expect.poll(shown).not.toEqual([0, 0])
      const conflicted = (await shown())[0] > 0 ? a : b
      const winner = conflicted === a ? b : a
      const winnerRoll = conflicted === a ? '8' : '3'
      await expect(conflictAlert(winner)).toHaveCount(0)
      await expect(firstFrame(winner, first)).toHaveText(winnerRoll)

      await conflicted.getByRole('button', { name: 'Stand vom anderen Gerät laden' }).click()
      await expect(conflictAlert(conflicted)).toHaveCount(0)
      await expect(firstFrame(conflicted, first)).toHaveText(winnerRoll)
      await expect.poll(() => rollsOnServer(request, setup.gameId)).toEqual([[Number(winnerRoll)], []])
    })

    test('Sync: ein neu hinzugefügter Spieler ist auf allen Geräten gleich am Zug', async ({ browser, request }) => {
      const [first, second] = setup.names
      const players = (await (await request.get('/api/players')).json()) as { name: string }[]
      const third = players[2].name
      const a = await openDevice(browser, setup.gameId)
      const b = await openDevice(browser, setup.gameId)

      // Erster Frame für beide, dann ist wieder der erste dran.
      for (const key of ['3', '4', '5', '2']) await a.keyboard.press(key)
      await expect(sheet(b, first)).toContainText('am Zug')

      // A nimmt mitten im Spiel einen dritten Spieler dazu, der seine fehlenden Frames zuerst nachholt.
      await pickPlayer(a, third)
      await catchUp(a).click()
      await expect(a.getByRole('dialog')).toHaveCount(0)

      // Beide Geräte zeigen denselben Spieler am Zug: den neuen, er hat noch keinen Frame.
      for (const page of [a, b]) {
        await expect(sheet(page, third)).toContainText('am Zug')
        await expect(sheet(page, first)).not.toContainText('am Zug')
        await expect(sheet(page, second)).not.toContainText('am Zug')
      }
      // Und nach dem Neuladen ebenso.
      await b.reload()
      await expect(sheet(b, third)).toContainText('am Zug')
    })

    test('Sync: ein Spieler, der reihum mitspielt, ist auf allen Geräten in derselben Reihenfolge am Zug', async ({ browser, request }) => {
      const [first, second] = setup.names
      const players = (await (await request.get('/api/players')).json()) as { name: string }[]
      const third = players[2].name
      const a = await openDevice(browser, setup.gameId)
      const b = await openDevice(browser, setup.gameId)

      // Erster Frame für beide, dann nimmt A einen dritten Spieler dazu, der reihum mitspielt.
      for (const key of ['3', '4', '5', '2']) await a.keyboard.press(key)
      await expect(sheet(b, first)).toContainText('am Zug')
      await pickPlayer(a, third)
      await rotate(a).click()

      // Er ist nicht sofort dran, sondern in dieser Runde als Letzter, auf beiden Geräten.
      for (const page of [a, b]) {
        await expect(sheet(page, third)).toContainText('ab Frame 2 dabei')
        await expect(sheet(page, first)).toContainText('am Zug')
      }
      await expect.poll(async () => (await (await request.get(`/api/games/${setup.gameId}`)).json()).entries[2].framesBehind).toBe(1)

      // Frame 2 der beiden anderen (auf B eingetragen), dann ist er dran, danach wieder der erste.
      for (const key of ['1', '2']) await b.keyboard.press(key)
      for (const page of [a, b]) await expect(sheet(page, second)).toContainText('am Zug')
      for (const key of ['3', '4']) await b.keyboard.press(key)
      for (const page of [a, b]) await expect(sheet(page, third)).toContainText('am Zug')
      await b.reload()
      await expect(sheet(b, third)).toContainText('am Zug')
      for (const key of ['7', '1']) await a.keyboard.press(key)
      for (const page of [a, b]) await expect(sheet(page, first)).toContainText('am Zug')
      await expect.poll(() => rollsOnServer(request, setup.gameId)).toEqual([[3, 4, 1, 2], [5, 2, 3, 4], [7, 1]])
    })

    test('Sync: Würfe von einem anderen Gerät, während die Rückfrage beim Hinzufügen offen ist, zählen mit', async ({ browser, request }) => {
      const [, second] = setup.names
      const players = (await (await request.get('/api/players')).json()) as { name: string }[]
      const third = players[2].name
      const a = await openDevice(browser, setup.gameId)
      const b = await openDevice(browser, setup.gameId)

      for (const key of ['3', '4', '5', '2']) await a.keyboard.press(key)
      await expect(firstFrame(b, second)).toHaveText(/5\s*2/)

      // A fragt, B trägt währenddessen Frame 2 für beide ein: Die Rückfrage zeigt den neuen Stand.
      await pickPlayer(a, third)
      await expect(a.getByRole('dialog')).toContainText('in Frame 2')
      for (const key of ['1', '2', '3', '4']) await b.keyboard.press(key)
      await expect(a.getByRole('dialog')).toContainText('in Frame 3')
      // Tasten wirken nicht auf den Spielzettel, solange die Rückfrage offen ist.
      await a.keyboard.press('7')
      await rotate(a).click()

      for (const page of [a, b]) await expect(sheet(page, third)).toContainText('ab Frame 3 dabei')
      await expect.poll(() => framesBehindOnServer(request, setup.gameId)).toEqual([0, 0, 2])
      await expect.poll(() => rollsOnServer(request, setup.gameId)).toEqual([[3, 4, 1, 2], [5, 2, 3, 4], []])
    })

    test('Sync: fügt ein anderes Gerät denselben Spieler hinzu, schließt die offene Rückfrage', async ({ browser, request }) => {
      const players = (await (await request.get('/api/players')).json()) as { name: string }[]
      const third = players[2].name
      const a = await openDevice(browser, setup.gameId)
      const b = await openDevice(browser, setup.gameId)

      for (const key of ['3', '4', '5', '2']) await a.keyboard.press(key)
      // B kennt den ersten Frame, fragt also beim Hinzufügen ebenso.
      await expect(firstFrame(b, setup.names[1])).toHaveText(/5\s*2/)

      await pickPlayer(a, third)
      await expect(a.getByRole('dialog')).toBeVisible()
      await pickPlayer(b, third)
      await catchUp(b).click()

      // Auf A ist die Rückfrage weg, der Spieler steht einmal im Spiel, so wie B ihn hinzugefügt hat.
      await expect(a.getByRole('dialog')).toHaveCount(0)
      await expect(sheet(a, third)).toContainText('am Zug')
      await expect(sheet(a, third)).toHaveCount(1)
      await expect.poll(() => framesBehindOnServer(request, setup.gameId)).toEqual([0, 0, 0])
    })

    test('Sync: allein offline eingetragen, nach dem Wiederverbinden von selbst gespeichert', async ({ browser, request }) => {
      const [first] = setup.names
      const a = await openDevice(browser, setup.gameId)
      const b = await openDevice(browser, setup.gameId)

      // Nur B hat kein Netz und trägt ein; sonst ändert niemand etwas. Ohne Netz scheitert das Speichern.
      await b.context().setOffline(true)
      await b.keyboard.press('5')
      await expect(b.getByRole('button', { name: 'Erneut speichern' })).toBeVisible()

      // Netz zurück: B speichert von selbst, ohne dass jemand „Erneut speichern“ tippt oder weiter einträgt.
      await b.context().setOffline(false)
      await expect.poll(() => rollsOnServer(request, setup.gameId)).toEqual([[5], []])
      await expect(b.getByRole('button', { name: 'Erneut speichern' })).toHaveCount(0)
      await expect(firstFrame(a, first)).toHaveText('5')
    })

    test('Sync: ein Gerät war offline und holt nach dem Wiederverbinden alles nach', async ({ browser, request }) => {
      const [first, second] = setup.names
      const a = await openDevice(browser, setup.gameId)
      const b = await openDevice(browser, setup.gameId)

      // B verliert das Netz und trägt trotzdem ein; A trägt währenddessen für den anderen Spieler ein.
      await b.context().setOffline(true)
      await b.getByRole('button', { name: second, exact: true }).click()
      await b.keyboard.press('6')
      await a.keyboard.press('2')
      await expect.poll(() => rollsOnServer(request, setup.gameId)).toEqual([[2], []])

      // Wieder online: B verbindet sich neu, führt zusammen und speichert nach (automatisch oder über „Erneut speichern“).
      await b.context().setOffline(false)
      const retry = b.getByRole('button', { name: 'Erneut speichern' })
      await expect(async () => {
        if (await retry.isVisible()) await retry.click()
        expect(await rollsOnServer(request, setup.gameId)).toEqual([[2], [6]])
      }).toPass()
      for (const page of [a, b]) {
        await expect(firstFrame(page, first)).toHaveText('2')
        await expect(firstFrame(page, second)).toHaveText('6')
        await expect(conflictAlert(page)).toHaveCount(0)
      }
    })

    test('Sync: Notizen und Würfe von verschiedenen Geräten gehen beide nicht verloren', async ({ browser, request }) => {
      const [first] = setup.names
      const a = await openDevice(browser, setup.gameId)
      const b = await openDevice(browser, setup.gameId)

      // A tippt Notizen (mit Leerzeichen am Ende), B trägt zugleich Würfe ein.
      const notes = a.getByLabel('Notizen')
      await notes.click()
      await notes.pressSequentially('Bahn klemmt ')
      await b.keyboard.press('9')
      await b.keyboard.press('0')
      await expect(firstFrame(a, first)).toHaveText('9-')
      // Das gerade getippte Leerzeichen bleibt im Feld, weitertippen geht nahtlos.
      await expect(notes).toHaveValue('Bahn klemmt ')
      await notes.pressSequentially('links')

      await expect
        .poll(async () => ((await (await request.get(`/api/games/${setup.gameId}`)).json()) as { notes: string | null }).notes)
        .toBe('Bahn klemmt links')
      await expect(b.getByLabel('Notizen')).toHaveValue('Bahn klemmt links')
      await expect(firstFrame(b, first)).toHaveText('9-')
    })

    test('Sync: „Meine Fassung trotzdem speichern“ setzt die eigenen Würfe überall durch', async ({ browser, request }) => {
      const [first] = setup.names
      const a = await openDevice(browser, setup.gameId)
      const b = await openDevice(browser, setup.gameId)

      await Promise.all([a.keyboard.press('3'), b.keyboard.press('8')])
      const shown = async () => [await conflictAlert(a).count(), await conflictAlert(b).count()]
      await expect.poll(shown).not.toEqual([0, 0])
      const conflicted = (await shown())[0] > 0 ? a : b
      const other = conflicted === a ? b : a
      const mine = conflicted === a ? '3' : '8'

      await conflicted.getByRole('button', { name: 'Meine Fassung trotzdem speichern' }).click()
      await expect(conflictAlert(conflicted)).toHaveCount(0)
      await expect.poll(() => rollsOnServer(request, setup.gameId)).toEqual([[Number(mine)], []])
      // Das andere Gerät hatte nichts Ungespeichertes mehr und übernimmt den neuen Stand.
      await expect(firstFrame(other, first)).toHaveText(mine)
      await expect(firstFrame(conflicted, first)).toHaveText(mine)
    })

    test('Sync: Live-Verbindung kommt verspätet, Speichern geht trotzdem, verpasste Änderungen kommen nach', async ({ browser, request }) => {
      const [first, second] = setup.names
      const a = await openDevice(browser, setup.gameId)

      // B lädt das Spiel, aber die Live-Verbindung kommt nicht zustande (etwa ein Proxy blockiert sie, Handy im Funkloch).
      const context = await browser.newContext()
      contexts.push(context)
      const b = await context.newPage()
      await b.route('**/api/events', (route) => route.abort())
      await b.goto(`/games/${setup.gameId}`)
      await expect(b.getByRole('heading', { name: 'Spiel bearbeiten' })).toBeVisible()
      await expect(b.getByText('Live', { exact: true })).toHaveCount(0)

      // A trägt ein – B erfährt davon nichts. B trägt selbst für den anderen Spieler ein und speichert trotzdem:
      // Der Server lehnt den alten Stand ab (409), B führt zusammen und speichert erneut.
      await a.keyboard.press('7')
      await expect.poll(() => rollsOnServer(request, setup.gameId)).toEqual([[7], []])
      await b.getByRole('button', { name: second, exact: true }).click()
      await b.keyboard.press('1')
      await expect.poll(() => rollsOnServer(request, setup.gameId)).toEqual([[7], [1]])
      await expect(firstFrame(b, first)).toHaveText('7')

      // A trägt weiter ein, B verpasst es; sobald die Live-Verbindung steht, holt B den Stand nach.
      await a.keyboard.press('2')
      await expect.poll(() => rollsOnServer(request, setup.gameId)).toEqual([[7, 2], [1]])
      await b.unroute('**/api/events')
      await expect(b.getByText('Live', { exact: true })).toBeVisible({ timeout: 20_000 })
      await expect(firstFrame(b, first)).toHaveText('72')
      await expect(firstFrame(a, second)).toHaveText('1')
      for (const page of [a, b]) await expect(conflictAlert(page)).toHaveCount(0)
    })
  })
}
