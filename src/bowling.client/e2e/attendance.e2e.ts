import { expect, test } from '@playwright/test'
import { baseUrl } from './servers.ts'

/**
 * Anwesenheitskalender per Tastatur: die Tabelle ist ein Tabstopp, darin wechseln die Pfeiltasten von Link zu Link
 * (sonst wären es über tausend Tabstopps).
 */
test('Anwesenheit: ein Tabstopp, Pfeiltasten im Kalender', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Tastatur')
  await page.goto('/stats/attendance')
  const table = page.locator('.attendance__table')
  await expect(table.locator('[data-grid-row]').first()).toBeVisible()
  await expect(table.locator('[tabindex="0"]')).toHaveCount(1)

  // Tab in die Tabelle: der Name in der ersten Zeile
  const first = table.locator('[data-grid-row="0"][data-grid-col="0"]')
  await first.focus()
  await expect(first).toBeFocused()

  // Pfeil rechts: ein Abend derselben Zeile; Pos1 zurück zum Namen
  await page.keyboard.press('ArrowRight')
  const focused = page.locator(':focus')
  await expect(focused).toHaveAttribute('data-grid-row', '0')
  await expect(focused).not.toHaveAttribute('data-grid-col', '0')
  await expect(table.locator('[tabindex="0"]')).toHaveCount(1)
  await page.keyboard.press('Home')
  await expect(first).toBeFocused()

  // Pfeil runter: Name der zweiten Zeile; Strg+Ende: letzter Link der Tabelle (Fußzeile „Spieler da“)
  await page.keyboard.press('ArrowDown')
  await expect(table.locator('[data-grid-row="1"][data-grid-col="0"]')).toBeFocused()
  await page.keyboard.press('Control+End')
  await expect(page.locator('.attendance__count a').last()).toBeFocused()

  // Tab verlässt die Tabelle mit einem Schritt
  await page.keyboard.press('Tab')
  await expect(page.locator(':focus')).not.toHaveAttribute('data-grid-row', /.*/)
})

test('Anwesenheit: Jahr steht in der URL und überlebt das Neuladen', async ({ page }) => {
  // Viele Daten: mehr Abende, als der Kalender auf einmal zeigt, also mit Jahresleiste
  await page.goto(`${baseUrl('large')}/stats/attendance?jahr=1999`)
  const years = page.getByRole('navigation', { name: 'Abende nach Jahr' })
  // Ein Jahr ohne Abende im Zeitraum zeigt die neuesten.
  await expect(years.locator('[aria-current="page"]')).toHaveText('Zuletzt')
  await years.getByRole('link', { name: /^‹/ }).click()
  await expect(page).toHaveURL(/jahr=\d{4}/)
  const year = (await years.locator('[aria-current="page"]').textContent())!
  expect(year).toMatch(/^\d{4}$/)
  await page.reload()
  await expect(years.locator('[aria-current="page"]')).toHaveText(year)
  // « und »: zum ältesten Jahr und zurück zu „Zuletzt“
  await expect(years.getByRole('link', { name: '‹ Früher' })).toHaveAttribute('title', /^Zum Jahr \d{4}$/)
  await years.getByRole('link', { name: '« Erstes' }).click()
  await expect(years.locator('[aria-current="page"]')).toHaveText((await years.locator('.segmented a').first().textContent())!)
  // Im ersten Jahr: beide Schritte zurück gesperrt, mit derselben Beschriftung
  await expect(years.getByRole('button', { name: '« Erstes' })).toBeDisabled()
  await expect(years.getByRole('button', { name: '‹ Früher' })).toBeDisabled()
  await years.getByRole('link', { name: 'Zuletzt »' }).click()
  await expect(years.locator('[aria-current="page"]')).toHaveText('Zuletzt')
  await expect(years.getByRole('button', { name: 'Zuletzt »' })).toBeDisabled()
  await expect(years.getByRole('button', { name: 'Später ›' })).toBeDisabled()
  await page.goBack()
  await page.goBack()
  await expect(years.locator('[aria-current="page"]')).toHaveText(year)
  await page.goBack()
  await expect(years.locator('[aria-current="page"]')).toHaveText('Zuletzt')
})

test('Anwesenheit: nach Team filtern, das Team steht in der URL', async ({ page, request }) => {
  const players: { id: number; name: string; teamId: number | null; teamName: string | null }[] = await (await request.get('/api/players')).json()
  const team = players.find((p) => p.teamId !== null)!
  const members = players.filter((p) => p.teamId === team.teamId).map((p) => p.name)

  await page.goto('/stats/attendance')
  const rowNames = page.locator('.attendance__table tbody th')
  await expect(rowNames.first()).toBeVisible()
  await page.getByRole('combobox', { name: 'Team' }).selectOption({ label: team.teamName! })
  await expect(page).toHaveURL(new RegExp(`team=${team.teamId}`))
  // Nur Mitglieder, und die Fußzeile zählt nur sie
  await expect(page.getByRole('rowheader', { name: 'Aus dem Team da' })).toBeVisible()
  for (const name of await rowNames.allTextContents()) expect(members).toContain(name)

  // Neu laden behält das Team, „Alle Spieler“ hebt den Filter auf
  await page.reload()
  await expect(page.getByRole('combobox', { name: 'Team' })).toHaveValue(String(team.teamId))
  await page.getByRole('combobox', { name: 'Team' }).selectOption({ label: 'Alle Spieler' })
  await expect(page).not.toHaveURL(/team=/)
  await expect(page.getByRole('rowheader', { name: 'Spieler da' })).toBeVisible()
})

test('Anwesenheit: Spieler wie in der Formkurve auswählen', async ({ page }) => {
  // Viele Daten: mehr Spieler, als Schalter und Tabelle ohne Weiteres zeigen
  await page.goto(`${baseUrl('large')}/stats/attendance`)
  const rowNames = page.locator('.attendance__table tbody th')
  await expect(rowNames).toHaveCount(30)
  const search = page.getByRole('searchbox', { name: 'Spieler suchen' })
  const toggles = page.getByRole('group', { name: 'Spieler in der Tabelle' })

  // Enter wählt den ersten Treffer; die Tabelle zeigt genau die Ausgewählten
  await search.fill('Anna')
  await search.press('Enter')
  await expect(search).toHaveValue('')
  await expect(rowNames).toHaveText(['Anna'])
  await toggles.getByRole('button', { name: 'Jonas', exact: true }).click()
  await expect(rowNames).toHaveCount(2)
  await expect(toggles.getByRole('button', { name: 'Jonas', exact: true })).toHaveAttribute('aria-pressed', 'true')

  // Abwählen per Schalter, dann alles aufheben
  await toggles.getByRole('button', { name: 'Anna', exact: true }).click()
  await expect(rowNames).toHaveText(['Jonas'])
  await toggles.getByRole('button', { name: /^Auswahl aufheben/ }).click()
  await expect(rowNames).toHaveCount(30)

  // Ohne Auswahl: alle Zeilen über den Knopf unter der Tabelle
  await page.getByRole('button', { name: /^Alle \d+ Spieler in der Tabelle zeigen$/ }).click()
  await expect.poll(() => rowNames.count()).toBeGreaterThan(30)
})
