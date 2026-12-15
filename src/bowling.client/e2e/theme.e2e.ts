import { expect, test } from '@playwright/test'

/** Wahl des Farbschemas in der Kopfleiste: Hell, Dunkel, System. */
test('Farbschema: Wahl gilt sofort, bleibt nach dem Neuladen und „System“ folgt dem Betriebssystem', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto('/#/stats')
  const html = page.locator('html')
  const select = page.getByRole('combobox', { name: 'Farbschema' })

  // Ab Werk „System“: folgt der (emulierten) Einstellung des Betriebssystems, auch wenn sie wechselt.
  await expect(select).toHaveValue('system')
  await expect(html).toHaveAttribute('data-theme', 'dark')
  await page.emulateMedia({ colorScheme: 'light' })
  await expect(html).toHaveAttribute('data-theme', 'light')

  // Feste Wahl schlägt die Systemeinstellung und überdauert das Neuladen.
  await select.selectOption('dark')
  await expect(html).toHaveAttribute('data-theme', 'dark')
  await expect(html).toHaveCSS('background-color', 'rgb(15, 20, 32)')
  await page.reload()
  await expect(select).toHaveValue('dark')
  await expect(html).toHaveAttribute('data-theme', 'dark')

  await page.emulateMedia({ colorScheme: 'dark' })
  await select.selectOption('light')
  await expect(html).toHaveAttribute('data-theme', 'light')
  await expect(html).toHaveCSS('background-color', 'rgb(244, 245, 248)')
})
