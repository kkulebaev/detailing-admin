import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../src/boot.js', () => ({
  getBootState: vi.fn().mockReturnValue('ok'),
  getBootHeadersMismatch: vi.fn().mockReturnValue(null),
  getBootNotConfiguredMessage: vi.fn().mockReturnValue(null),
  isDbReady: vi.fn().mockReturnValue(false),
  init: vi.fn(),
  initDb: vi.fn(),
}))

vi.mock('../src/sheets.js', () => ({
  appendBooking: vi.fn(),
  verifyHeaders: vi.fn(),
  _setClientForTest: vi.fn(),
}))

import { createApp } from '../src/server.js'
import { adminCookie } from './auth-helpers.js'

const app = createApp()
const WORKS_WITHOUT_DB = new Set(['POST /api/bookings', 'GET /api/notifications/push/config'])

const guarded = [
  ...new Set(
    app.routes
      .filter((r) => r.method !== 'ALL' && r.path.startsWith('/api/'))
      .filter((r) => !r.path.startsWith('/api/auth/'))
      .map((r) => `${r.method} ${r.path}`),
  ),
].filter((route) => !WORKS_WITHOUT_DB.has(route))

describe('роуты без готовой БД', () => {
  let cookie: string

  beforeEach(async () => {
    cookie = await adminCookie()
  })

  it.each(guarded)('%s → 503', async (route) => {
    const [method, path] = route.split(' ')
    const res = await app.request(path.replace(/:\w+(\{[^}]*\})?/g, '1'), {
      method,
      headers: { Cookie: cookie },
    })
    expect(res.status).toBe(503)
    expect(res.headers.get('X-Request-Id')).toBeTruthy()
    expect(await res.json()).toMatchObject({ error: 'unavailable', reason: 'not_configured' })
  })

  it('без входа отвечает 401, а не 503', async () => {
    expect((await app.request('/api/clients')).status).toBe(401)
  })

  it('форма записи доходит до валидации', async () => {
    const res = await app.request('/api/bookings', {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: '{}',
    })
    expect(res.status).toBe(400)
  })

  it('ключ push отдается', async () => {
    const res = await app.request('/api/notifications/push/config', {
      headers: { Cookie: cookie },
    })
    expect(res.status).toBe(200)
  })
})
