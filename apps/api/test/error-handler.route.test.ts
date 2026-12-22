import { DrizzleQueryError } from 'drizzle-orm/errors'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../src/boot.js', () => ({
  getBootState: vi.fn().mockReturnValue('ok'),
  getBootHeadersMismatch: vi.fn().mockReturnValue(null),
  getBootNotConfiguredMessage: vi.fn().mockReturnValue(null),
  isDbReady: vi.fn().mockReturnValue(true),
  init: vi.fn(),
  initDb: vi.fn(),
}))

vi.mock('../src/db/users.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/db/users.js')>()),
  listAccounts: vi.fn(),
}))

import { listAccounts } from '../src/db/users.js'
import { baseLogger } from '../src/log.js'
import { createApp } from '../src/server.js'
import { adminCookie } from './auth-helpers.js'

const app = createApp()

describe('общий обработчик ошибок', () => {
  const logged = vi.spyOn(baseLogger, 'error')
  let cookie: string

  beforeEach(async () => {
    cookie = await adminCookie()
  })
  afterEach(() => {
    logged.mockClear()
  })

  it('отвечает 500 internal и пишет ошибку в лог без параметров запроса', async () => {
    vi.mocked(listAccounts).mockRejectedValue(
      new DrizzleQueryError(
        'select * from clients where phone = $1',
        ['+79990001122'],
        new Error('connection terminated'),
      ),
    )
    const res = await app.request('/api/users', { headers: { Cookie: cookie } })

    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ ok: false, error: 'internal' })
    expect(logged).toHaveBeenCalledTimes(1)
    const [fields] = logged.mock.calls[0]
    expect(fields).toMatchObject({
      event: 'request.error',
      request_id: res.headers.get('X-Request-Id'),
      method: 'GET',
      path: '/api/users',
      cause: 'connection terminated',
    })
    expect(JSON.stringify(fields)).toContain('phone = $1')
    expect(JSON.stringify(fields)).not.toContain('79990001122')
  })

  it('битый JSON остается 400 и не попадает в лог ошибок', async () => {
    const res = await app.request('/api/pricelist/sections', {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: '{',
    })
    expect(res.status).toBe(400)
    expect(logged).not.toHaveBeenCalled()
  })
})
