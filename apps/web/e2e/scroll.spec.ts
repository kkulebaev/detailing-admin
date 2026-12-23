import { expect, test, type Page } from '@playwright/test'
import { login } from './helpers'

const scrollY = (page: Page) => page.evaluate(() => window.scrollY)

// Телефон: на нем листается окно, а не таблица внутри страницы.
test.use({ viewport: { width: 390, height: 420 } })

async function openFromMenu(page: Page, name: string) {
  await page.getByRole('button', { name: 'Еще' }).click()
  await page.getByRole('dialog').getByRole('link', { name, exact: true }).click()
}

test('новая страница открывается сверху, а «Назад» возвращает прежнее место', async ({ page }) => {
  await login(page, 'e2e-admin')
  await page.goto('/analytics')
  await expect(page.getByText('Топ клиентов по сумме')).toBeVisible()
  await page.evaluate(() => window.scrollTo(0, 500))
  await expect.poll(() => scrollY(page)).toBe(500)

  await openFromMenu(page, 'Клиенты')
  await expect(page).toHaveURL(/\/clients/)
  await expect.poll(() => scrollY(page)).toBe(0)

  await page.goBack()
  await expect(page).toHaveURL(/\/analytics/)
  await expect.poll(() => scrollY(page)).toBe(500)
})

test('смена фильтра в адресе не сбрасывает прокрутку', async ({ page }) => {
  await login(page, 'e2e-admin')
  await page.goto('/analytics')
  await expect(page.getByText('Топ клиентов по сумме')).toBeVisible()
  await page.getByRole('tab', { name: 'Месяц' }).scrollIntoViewIfNeeded()
  const before = await scrollY(page)
  expect(before).toBeGreaterThan(0)

  await page.getByRole('tab', { name: 'Месяц' }).click()
  await expect(page).toHaveURL(/month/)
  expect(await scrollY(page)).toBe(before)
})
