import { expect, test, type Page } from '@playwright/test'
import { fakesState, login } from './helpers'

const phoneField = (page: Page) => page.getByPlaceholder('+7 (___) ___-__-__')
const nameField = (page: Page) => page.getByLabel('Имя', { exact: true })

interface CapturedEvent {
  event: string
  properties: Record<string, unknown>
}

// Работает настоящий SDK, перехвачена только отправка. Под автоматизацией он считает
// браузер ботом и молчит, поэтому признак прячем.
async function recordAnalytics(page: Page) {
  const events: CapturedEvent[] = []
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'webdriver', { get: () => false })
    Object.defineProperty(navigator, 'userAgentData', { get: () => undefined })
  })
  await page.route('**/relay/**', async (route) => {
    const body = route.request().postDataJSON() as { batch: CapturedEvent[] }
    events.push(...body.batch)
    await route.fulfill({ json: { status: 1 } })
  })
  return events
}

async function fillBooking(page: Page, client: { phone: string; name: string; car: string }) {
  await page.getByPlaceholder('ЧЧ:ММ').first().fill('10:00')
  await phoneField(page).fill(client.phone)
  await nameField(page).fill(client.name)
  await page.getByLabel('Марка и модель', { exact: true }).fill(client.car)
  await page.keyboard.press('Escape')

  await page.getByRole('combobox', { name: 'Услуга: Выбрать услугу' }).click()
  await page.getByRole('option', { name: /Полировка кузова/ }).click()
  await page.keyboard.press('Escape')

  await page.getByRole('button', { name: 'Не выбрано' }).click()
  await page.getByRole('dialog').getByText('Мастер Петр').click()
  await page.keyboard.press('Escape')

  await page.getByRole('combobox', { name: 'Ответственный' }).click()
  await page.getByRole('option', { name: 'Мастер Петр' }).click()
}

test('сохраняет запись в таблицу и зеркало', async ({ page }) => {
  const analytics = await recordAnalytics(page)
  await login(page, 'e2e-admin')
  await fillBooking(page, { phone: '9160000001', name: 'Анна', car: 'Kia Rio' })
  await expect(page.getByText('Отправить уведомление')).toHaveCount(0)

  await page.getByRole('button', { name: 'Сохранить запись' }).click()
  await expect(page.getByText('Запись сохранена')).toBeVisible()
  await expect
    .poll(() => analytics.find((e) => e.event === 'booking_created')?.properties)
    .toMatchObject({
      distinct_id: 'e2e-admin',
      installed_app: false,
      push_enabled: false,
      app_version: 'dev',
    })

  const { sheetRows, telegramMessages } = await fakesState()
  const row = sheetRows.find((r) => r[2] === 'Анна')
  expect(row).toBeDefined()
  expect(row?.[1]).toBe('10:00')
  expect(row?.[4]).toBe('Kia Rio')
  expect(row?.[5]).toContain('Полировка кузова')
  expect(row?.[9]).toBe('Мастер Петр')
  // Имя клиента не уходит в Telegram никому: ни старым путем, ни через уведомления.
  expect(telegramMessages.some((m) => m.text.includes('Анна'))).toBe(false)

  await page.goto('/bookings')
  await expect(page.getByText('Анна').first()).toBeVisible()
})

test('поясняет каждое незаполненное поле по-русски', async ({ page }) => {
  const analytics = await recordAnalytics(page)
  await login(page, 'e2e-admin')
  const rowsBefore = (await fakesState()).sheetRows.length

  await page.getByRole('button', { name: 'Сохранить запись' }).click()

  await expect(page.getByText('Выберите ответственного')).toBeVisible()
  // Кнопка в конце формы, а первая ошибка — в начале.
  await expect(page.getByText('Укажите время в формате ЧЧ:ММ')).toBeInViewport()
  await expect(page.getByText('Проверьте выделенные поля')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Не выбрано' })).toHaveAttribute(
    'aria-invalid',
    'true',
  )
  await expect(page.getByText(/Invalid input/)).toHaveCount(0)
  expect((await fakesState()).sheetRows).toHaveLength(rowsBefore)
  await expect
    .poll(() => analytics.find((e) => e.event === 'booking_form_error')?.properties)
    .toMatchObject({
      distinct_id: 'e2e-admin',
      reason: 'client_validation',
      fields: expect.stringContaining('responsible'),
    })
})

test('показывает баннер, если таблица недоступна', async ({ page }) => {
  await login(page, 'e2e-admin')
  await page.route('**/api/bookings', (route) =>
    route.request().method() === 'POST'
      ? route.fulfill({
          status: 503,
          json: { ok: false, error: 'unavailable', reason: 'not_configured', message: 'нет ключа' },
        })
      : route.fallback(),
  )
  await fillBooking(page, { phone: '9160000005', name: 'Елена', car: 'Kia Rio' })
  await page.getByRole('button', { name: 'Сохранить запись' }).click()

  await expect(page.getByText(/Сервис не сконфигурирован/)).toBeInViewport()
})

test('узнает вернувшегося клиента по телефону', async ({ page }) => {
  await login(page, 'e2e-admin')
  await fillBooking(page, { phone: '9160000002', name: 'Борис', car: 'Lada Vesta' })
  await page.getByRole('button', { name: 'Сохранить запись' }).click()
  await expect(page.getByText('Запись сохранена')).toBeVisible()

  await page.reload()
  await phoneField(page).fill('9160000002')

  await expect(page.getByText('Найден клиент с именем: Борис')).toBeVisible()
  await expect(nameField(page)).toHaveValue('Борис')
})

test('удаленная запись возвращается из корзины, а история это помнит', async ({ page }) => {
  const analytics = await recordAnalytics(page)
  await login(page, 'e2e-admin')
  await fillBooking(page, { phone: '9160000003', name: 'Галина', car: 'Skoda Octavia' })
  await page.getByRole('button', { name: 'Сохранить запись' }).click()
  await expect(page.getByText('Запись сохранена')).toBeVisible()

  await page.goto('/bookings')
  await page.getByRole('button', { name: 'Удалить запись Галина' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Удалить' }).click()
  await expect(page.getByText('Запись удалена')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Удалить запись Галина' })).toHaveCount(0)

  await page.getByRole('button', { name: 'Удаленные' }).click()
  const trash = page.getByRole('dialog', { name: 'Удаленные записи' })
  await expect(trash.getByText('Skoda Octavia')).toBeVisible()
  await trash.getByRole('button', { name: 'Восстановить' }).click()
  await expect(page.getByText('Запись восстановлена')).toBeVisible()
  await expect(trash.getByText('Удаленных записей нет')).toBeVisible()
  await page.keyboard.press('Escape')

  await page.getByLabel('Компактный режим').first().check()
  await page.getByText('Галина').first().click()
  await page.getByRole('button', { name: 'История изменений' }).click()
  const details = page.getByRole('dialog', { name: 'Skoda Octavia' })
  const history = details.getByRole('listitem')
  await expect(history.filter({ hasText: 'создание' })).toBeVisible()
  await expect(history.filter({ hasText: 'удаление' })).toBeVisible()
  await expect(history.filter({ hasText: 'восстановление' })).toBeVisible()

  const clicks = () => analytics.filter((e) => e.event === '$autocapture')
  await expect.poll(() => JSON.stringify(clicks())).toContain('История изменений')
  expect(clicks().every((e) => e.properties.distinct_id === 'e2e-admin')).toBe(true)
  // Введенное в поля формы SDK не собирает.
  expect(JSON.stringify(clicks())).not.toContain('9160000003')
})

test('правка записи пересчитывает сумму по услугам из прайса', async ({ page }) => {
  await login(page, 'e2e-admin')
  await fillBooking(page, { phone: '9160000004', name: 'Дмитрий', car: 'Mazda 6' })
  await page.getByRole('button', { name: 'Сохранить запись' }).click()
  await expect(page.getByText('Запись сохранена')).toBeVisible()

  await page.goto('/bookings')
  await page.getByRole('button', { name: 'Редактировать запись Дмитрий' }).click()
  const dialog = page.getByRole('dialog', { name: 'Редактировать запись' })
  const amount = dialog.getByLabel('Сумма, ₽')
  await expect(dialog.getByLabel('Цена услуги Полировка кузова')).toHaveValue('6 000')
  await expect(amount).toHaveValue('6 000')

  await dialog.getByRole('combobox', { name: /^Услуга:/ }).click()
  await page.getByRole('option', { name: /Химчистка салона/ }).click()
  await page.keyboard.press('Escape')

  await expect(amount).toHaveValue('10 000')
  await expect(dialog.getByText('Сумма изменилась: было 6 000 ₽')).toBeVisible()
  await dialog.getByRole('button', { name: 'Сохранить' }).click()
  await expect(page.getByText('Запись обновлена')).toBeVisible()

  await page.getByRole('button', { name: 'Редактировать запись Дмитрий' }).click()
  await expect(dialog.getByLabel('Цена услуги Химчистка салона')).toHaveValue('4 000')
  await expect(amount).toHaveValue('10 000')
  await expect(dialog.getByText(/Сумма изменилась/)).toHaveCount(0)

  // Правки в приложении не доходят до листа.
  const { sheetRows } = await fakesState()
  expect(sheetRows.find((r) => r[2] === 'Дмитрий')?.[5]).toBe('Кузов: Полировка кузова')
})

test('поиск по клиенту не уходит в аналитику', async ({ page }) => {
  const analytics = await recordAnalytics(page)
  await login(page, 'e2e-admin')
  await page.goto('/bookings?q=9160000001')
  await expect
    .poll(() => analytics.filter((e) => e.event === '$pageview').map((e) => e.properties.$pathname))
    .toContain('/bookings')
  // SDK копит метрики скорости 5 секунд и шлет их одним событием.
  await expect
    .poll(() => analytics.find((e) => e.event === '$web_vitals')?.properties, { timeout: 15_000 })
    .toMatchObject({ $web_vitals_FCP_value: expect.any(Number) })
  await page.goto('/profile')
  await expect
    .poll(() => analytics.filter((e) => e.event === '$pageview').map((e) => e.properties.$pathname))
    .toContain('/profile')
  expect(JSON.stringify(analytics)).not.toContain('9160000001')
})
