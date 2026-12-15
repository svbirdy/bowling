import { expect, test } from '@playwright/test'

/** Wahl des Farbschemas in der Kopfleiste: Hell, Dunkel, System. */
test('Farbschema: Wahl gilt sofort, bleibt nach dem Neuladen und „System“ folgt dem Betriebssystem', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto('/#/stats')
  const html = page.locator('html')
  const group = page.getByRole('radiogroup', { name: 'Farbschema' })
  const option = (name: string) => group.getByRole('radio', { name })

  // Ab Werk „System“: folgt der (emulierten) Einstellung des Betriebssystems, auch wenn sie wechselt.
  await expect(option('System')).toBeChecked()
  await expect(html).toHaveAttribute('data-theme', 'dark')
  await page.emulateMedia({ colorScheme: 'light' })
  await expect(html).toHaveAttribute('data-theme', 'light')

  // Feste Wahl schlägt die Systemeinstellung und überdauert das Neuladen.
  await option('Dunkel').check()
  await expect(html).toHaveAttribute('data-theme', 'dark')
  await expect(html).toHaveCSS('background-color', 'rgb(15, 20, 32)')
  await page.reload()
  await expect(option('Dunkel')).toBeChecked()
  await expect(html).toHaveAttribute('data-theme', 'dark')

  await page.emulateMedia({ colorScheme: 'dark' })
  await option('Hell').check()
  await expect(html).toHaveAttribute('data-theme', 'light')
  await expect(html).toHaveCSS('background-color', 'rgb(244, 245, 248)')
})

test('Farbschema: per Tastatur wählbar', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto('/#/games')
  const option = (name: string) => page.getByRole('radiogroup', { name: 'Farbschema' }).getByRole('radio', { name })
  await option('System').focus()
  await page.keyboard.press('ArrowRight')
  await expect(option('Hell')).toBeChecked()
  await page.keyboard.press('ArrowRight')
  await expect(option('Dunkel')).toBeChecked()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
})
