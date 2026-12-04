import { expect, test } from '@playwright/test'
import { fakesState, login, telegramUpdate } from './helpers'

const GROUP = -100900001

const messagesTo = async (chatId: number) =>
  (await fakesState()).telegramMessages
    .filter((m) => String(m.chat_id) === String(chatId))
    .map((m) => m.text)

test('админ подключает группу, туда приходят записи без клиента, удаление бота отвязывает', async ({
  page,
}) => {
  await page
    .context()
    .route('https://t.me/**', (route) =>
      route.fulfill({ status: 200, contentType: 'text/html', body: '<html></html>' }),
    )
  await login(page, 'e2e-admin')
  await page.goto('/profile')

  const popupPromise = page.waitForEvent('popup')
  await page.getByRole('button', { name: 'Подключить группу' }).click()
  const popup = await popupPromise
  await popup.waitForURL(/^https:\/\/t\.me\/dazzle_e2e_bot\?startgroup=/)
  const token = new URL(popup.url()).searchParams.get('startgroup')
  await popup.close()

  await telegramUpdate(GROUP, `/start@dazzle_e2e_bot ${token}`, {
    type: 'supergroup',
    title: 'Студия',
  })
  expect(await messagesTo(GROUP)).toEqual(['Уведомления о записях будут приходить в этот чат'])

  await page.bringToFront()
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await expect(page.getByText('Студия')).toBeVisible()

  const booking = await page.request.post('/api/bookings', {
    headers: { 'Idempotency-Key': 'e2e-team-chat-booking' },
    data: {
      dateFrom: '27.11.2026',
      time: '11:00',
      name: 'Евлампия',
      phone: '+79160000077',
      car: 'Skoda Octavia',
      service: 'Химчистка салона',
      amount: 4000,
      master: ['Мастер Петр'],
      responsible: 'Мастер Петр',
      carClass: 2,
    },
  })
  expect(booking.status()).toBe(201)

  const bookingMessage = () =>
    messagesTo(GROUP).then((all) => all.find((t) => t.startsWith('<b>Новая запись</b>')))
  await expect.poll(bookingMessage).toBeDefined()
  const text = (await bookingMessage())!
  expect(text).toContain('Skoda Octavia')
  expect(text).toContain('Химчистка салона')
  expect(text).toContain('Мастер Петр')
  expect(text).not.toContain('Евлампия')
  expect(text).not.toContain('9160000077')
  expect(text).not.toContain('4000')

  // Бота убрали из группы: привязка снимается, профиль снова предлагает подключить.
  await telegramUpdate(GROUP, '', { type: 'supergroup', memberStatus: 'kicked' })
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await expect(page.getByRole('button', { name: 'Подключить группу' })).toBeVisible()
})
