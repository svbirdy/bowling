import { expect, test } from '@playwright/test'

/** Suchfelder (SearchInput): eigener Löschen-Knopf, Escape, auf dem Handy groß genug für den Finger. */
test('Suche: Löschen-Knopf und Escape leeren das Feld, der Fokus bleibt darin', async ({ page, isMobile }) => {
  await page.goto('/players')
  const search = page.getByRole('searchbox', { name: 'Spieler suchen' })
  const clear = page.getByRole('button', { name: 'Suche löschen' })

  await expect(clear).toHaveCount(0)
  await search.fill('xyz-gibt-es-nicht')
  await expect(page.getByText('Kein Spieler passt zu Suche und Filter.')).toBeVisible()

  // Knopf sitzt im Feld und ist mindestens 24 px (WCAG 2.5.8), auf dem Handy 44 px groß.
  const box = (await clear.boundingBox())!
  const field = (await search.boundingBox())!
  expect(box.x + box.width).toBeLessThanOrEqual(field.x + field.width + 1)
  expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(isMobile ? 44 : 24)

  if (isMobile) await clear.tap()
  else await clear.click()
  await expect(search).toHaveValue('')
  await expect(search).toBeFocused()
  await expect(clear).toHaveCount(0)
  await expect(page.getByText('Kein Spieler passt zu Suche und Filter.')).toHaveCount(0)

  await search.fill('abc')
  await search.press('Escape')
  await expect(search).toHaveValue('')
})

test('Suche: Namen werden nicht autokorrigiert', async ({ page }) => {
  await page.goto('/players')
  const search = page.getByRole('searchbox', { name: 'Spieler suchen' })
  await expect(search).toHaveAttribute('autocorrect', 'off')
  await expect(search).toHaveAttribute('spellcheck', 'false')
})
