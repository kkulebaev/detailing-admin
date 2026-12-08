import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../src/env.js', async () => ({
  env: {
    PORT: 3000,
    SPREADSHEET_ID: 'test-sheet-id',
    SHEET_NAME: 'Запись 2026',
    GOOGLE_SERVICE_ACCOUNT_JSON_B64: Buffer.from('{}').toString('base64'),
    ...(await import('./auth-env.js')).AUTH_ENV,
    WEB_ORIGIN: 'http://localhost:5173',
    LOG_LEVEL: 'silent',
  },
}))

vi.mock('../src/log.js', () => ({
  baseLogger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    child: vi.fn().mockReturnThis(),
  },
}))

vi.mock('../src/boot.js', () => ({
  getBootState: vi.fn().mockReturnValue('ok'),
  getBootHeadersMismatch: vi.fn().mockReturnValue(null),
  getBootNotConfiguredMessage: vi.fn().mockReturnValue(null),
  isDbReady: vi.fn().mockReturnValue(true),
  init: vi.fn(),
  initDb: vi.fn(),
}))

vi.mock('../src/sheets.js', () => ({
  appendBooking: vi.fn(),
  verifyHeaders: vi.fn(),
  _setClientForTest: vi.fn(),
}))

vi.mock('../src/db/clients.js', () => ({
  upsertClient: vi.fn(),
}))

// Настоящий MasterError, чтобы в роуте работал маппинг `err instanceof MasterError`.
vi.mock('../src/db/masters.js', () => {
  class MasterError extends Error {
    constructor(public readonly code: string) {
      super(code)
      this.name = 'MasterError'
    }
  }
  return {
    MasterError,
    listMasters: vi.fn(),
    createMaster: vi.fn(),
    updateMaster: vi.fn(),
    deleteMaster: vi.fn(),
    reorderMasters: vi.fn(),
  }
})

import { createApp } from '../src/server.js'
import { isDbReady } from '../src/boot.js'
import {
  MasterError,
  listMasters,
  createMaster,
  updateMaster,
  deleteMaster,
  reorderMasters,
} from '../src/db/masters.js'
import { adminCookie, employeeCookie } from './auth-helpers.js'

const master = (over: Partial<Record<string, unknown>> = {}) => ({
  id: 1,
  name: 'Иван Содель',
  position: 0,
  canBeResponsible: true,
  paidSalary: true,
  archived: false,
  userId: '00000000-0000-4000-8000-000000000006',
  ...over,
})

// Задается в beforeEach — каждый запрос идет с валидной cookie сессии админа.
let authCookie = ''

function req(
  app: ReturnType<typeof createApp>,
  path: string,
  method: string,
  body?: unknown,
  cookie: string = authCookie,
): Response | Promise<Response> {
  // Роуты списка/создания смонтированы ровно на '/api/masters' — со слэшем на конце
  // (`/api/masters/`) строгий матчинг Hono отдает 404.
  const suffix = path === '/' ? '' : path
  return app.request(`/api/masters${suffix}`, {
    method,
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

describe('/api/masters', () => {
  let app: ReturnType<typeof createApp>

  beforeEach(async () => {
    app = createApp()
    authCookie = await adminCookie()
    vi.mocked(isDbReady).mockReturnValue(true)
  })

  it('GET / без cookie сессии → 401', async () => {
    const res = await req(app, '/', 'GET', undefined, '')
    expect(res.status).toBe(401)
    const body = await res.json()
    expect(body.error).toBe('unauthorized')
    expect(vi.mocked(listMasters)).not.toHaveBeenCalled()
  })

  it('GET / с сессией employee отдает список мастеров (только чтение, все роли)', async () => {
    vi.mocked(listMasters).mockResolvedValue([master()])
    const res = await req(app, '/', 'GET', undefined, await employeeCookie())
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.ok).toBe(true)
    expect(vi.mocked(listMasters)).toHaveBeenCalled()
  })

  it('POST / с сессией employee → 403 (запись только для админа)', async () => {
    const res = await req(
      app,
      '/',
      'POST',
      { name: 'Новый Мастер', canBeResponsible: true },
      await employeeCookie(),
    )
    expect(res.status).toBe(403)
    const body = await res.json()
    expect(body.error).toBe('forbidden')
    expect(vi.mocked(createMaster)).not.toHaveBeenCalled()
  })

  it('GET / отдает список мастеров', async () => {
    vi.mocked(listMasters).mockResolvedValue([
      master(),
      master({ id: 2, name: 'Петр Новый', position: 1 }),
    ])
    const res = await req(app, '/', 'GET')
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.ok).toBe(true)
    expect(body.masters).toHaveLength(2)
    expect(res.headers.get('X-Request-Id')).toBeTruthy()
  })

  it('POST / создает мастера → 201', async () => {
    vi.mocked(createMaster).mockResolvedValue(master({ id: 3, name: 'Новый Мастер' }))
    const res = await req(app, '/', 'POST', {
      name: 'Новый Мастер',
      canBeResponsible: true,
      paidSalary: true,
      userId: '0b3c6f0e-6f8b-4a8e-9d2f-1c2b3a4d5e6f',
    })
    expect(res.status).toBe(201)
    const body = await res.json()
    expect(body.ok).toBe(true)
    expect(body.master.name).toBe('Новый Мастер')
  })

  it('POST / отбрасывает telegramId от старых клиентов → 201', async () => {
    vi.mocked(createMaster).mockResolvedValue(master({ id: 3, name: 'Новый Мастер' }))
    const res = await req(app, '/', 'POST', {
      name: 'Новый Мастер',
      canBeResponsible: true,
      paidSalary: true,
      telegramId: '123456789',
      userId: '0b3c6f0e-6f8b-4a8e-9d2f-1c2b3a4d5e6f',
    })
    expect(res.status).toBe(201)
    expect(vi.mocked(createMaster)).toHaveBeenCalledWith({
      name: 'Новый Мастер',
      canBeResponsible: true,
      paidSalary: true,
      userId: '0b3c6f0e-6f8b-4a8e-9d2f-1c2b3a4d5e6f',
    })
  })

  it.each([null, undefined])(
    'POST / без аккаунта (userId=%s) → 400 с ошибкой поля userId',
    async (userId) => {
      const res = await req(app, '/', 'POST', {
        name: 'Новый Мастер',
        canBeResponsible: true,
        paidSalary: true,
        userId,
      })
      expect(res.status).toBe(400)
      const body = await res.json()
      expect(body.error).toBe('validation')
      expect(body.issues[0].path).toEqual(['userId'])
      expect(vi.mocked(createMaster)).not.toHaveBeenCalled()
    },
  )

  it('POST / с повторяющимся именем → 409 duplicate_name', async () => {
    vi.mocked(createMaster).mockRejectedValue(new MasterError('duplicate_name'))
    const res = await req(app, '/', 'POST', {
      name: 'Иван Содель',
      canBeResponsible: true,
      paidSalary: true,
      userId: '0b3c6f0e-6f8b-4a8e-9d2f-1c2b3a4d5e6f',
    })
    expect(res.status).toBe(409)
    const body = await res.json()
    expect(body.error).toBe('conflict')
    expect(body.reason).toBe('duplicate_name')
  })

  it('POST / привязывает аккаунт → 201, передавая userId дальше', async () => {
    const userId = '0b3c6f0e-6f8b-4a8e-9d2f-1c2b3a4d5e6f'
    vi.mocked(createMaster).mockResolvedValue(master({ id: 3, userId }))
    const res = await req(app, '/', 'POST', {
      name: 'Новый Мастер',
      canBeResponsible: true,
      paidSalary: true,
      userId,
    })
    expect(res.status).toBe(201)
    expect((await res.json()).master.userId).toBe(userId)
    expect(vi.mocked(createMaster)).toHaveBeenCalledWith(expect.objectContaining({ userId }))
  })

  it('POST / с аккаунтом, привязанным к другому мастеру → 409 duplicate_user', async () => {
    vi.mocked(createMaster).mockRejectedValue(new MasterError('duplicate_user'))
    const res = await req(app, '/', 'POST', {
      name: 'Новый Мастер',
      canBeResponsible: true,
      paidSalary: true,
      userId: '0b3c6f0e-6f8b-4a8e-9d2f-1c2b3a4d5e6f',
    })
    expect(res.status).toBe(409)
    expect(await res.json()).toMatchObject({ error: 'conflict', reason: 'duplicate_user' })
  })

  it('PATCH /{id} с неизвестным аккаунтом → 400 с ошибкой поля userId', async () => {
    vi.mocked(updateMaster).mockRejectedValue(new MasterError('unknown_user'))
    const res = await req(app, '/1', 'PATCH', {
      name: 'Иван Содель',
      canBeResponsible: true,
      paidSalary: true,
      userId: '0b3c6f0e-6f8b-4a8e-9d2f-1c2b3a4d5e6f',
    })
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toBe('validation')
    expect(body.issues[0].path).toEqual(['userId'])
  })

  it('POST / отклоняет имя с префиксом инъекции → 400', async () => {
    const res = await req(app, '/', 'POST', { name: '=SUM(A1)' })
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toBe('validation')
    expect(vi.mocked(createMaster)).not.toHaveBeenCalled()
  })

  it('PATCH /{id} обновляет мастера → 200', async () => {
    vi.mocked(updateMaster).mockResolvedValue(
      master({ name: 'Иван Содель', canBeResponsible: false }),
    )
    const res = await req(app, '/1', 'PATCH', {
      name: 'Иван Содель',
      canBeResponsible: false,
      paidSalary: true,
      userId: '0b3c6f0e-6f8b-4a8e-9d2f-1c2b3a4d5e6f',
    })
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.ok).toBe(true)
    expect(body.master.canBeResponsible).toBe(false)
  })

  it('PATCH /{id} без canBeResponsible → 400, молча не возвращает его в true', async () => {
    const res = await req(app, '/1', 'PATCH', { name: 'Иван Содель' })
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toBe('validation')
    expect(vi.mocked(updateMaster)).not.toHaveBeenCalled()
  })

  it('PATCH /{id} для несуществующей строки → 404', async () => {
    vi.mocked(updateMaster).mockRejectedValue(new MasterError('not_found'))
    const res = await req(app, '/999', 'PATCH', {
      name: 'Петр Новый',
      canBeResponsible: true,
      paidSalary: true,
      userId: '0b3c6f0e-6f8b-4a8e-9d2f-1c2b3a4d5e6f',
    })
    expect(res.status).toBe(404)
    const body = await res.json()
    expect(body.error).toBe('not_found')
  })

  it('DELETE /{id} → 200', async () => {
    vi.mocked(deleteMaster).mockResolvedValue(undefined)
    const res = await req(app, '/1', 'DELETE')
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.ok).toBe(true)
    expect(vi.mocked(deleteMaster)).toHaveBeenCalledWith(1)
  })

  it('PATCH /reorder → 200', async () => {
    vi.mocked(reorderMasters).mockResolvedValue([
      master({ id: 2, position: 0 }),
      master({ id: 1, position: 1 }),
    ])
    const res = await req(app, '/reorder', 'PATCH', { ids: [2, 1] })
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.ok).toBe(true)
    expect(body.masters[0].id).toBe(2)
    expect(vi.mocked(reorderMasters)).toHaveBeenCalledWith([2, 1])
  })

  it('PATCH /reorder с некорректным набором → 400 invalid_order', async () => {
    vi.mocked(reorderMasters).mockRejectedValue(new MasterError('invalid_order'))
    const res = await req(app, '/reorder', 'PATCH', { ids: [2] })
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toBe('validation')
    expect(body.reason).toBe('invalid_order')
  })

  it.each([
    ['/', 'GET', undefined],
    [
      '/',
      'POST',
      {
        name: 'Новый Мастер',
        canBeResponsible: true,
        paidSalary: true,
        userId: '0b3c6f0e-6f8b-4a8e-9d2f-1c2b3a4d5e6f',
      },
    ],
    ['/reorder', 'PATCH', { ids: [1] }],
    [
      '/1',
      'PATCH',
      {
        name: 'Новый Мастер',
        canBeResponsible: true,
        paidSalary: true,
        userId: '0b3c6f0e-6f8b-4a8e-9d2f-1c2b3a4d5e6f',
      },
    ],
    ['/1', 'DELETE', undefined],
  ])('%s %s возвращает 503, если БД не готова', async (path, method, body) => {
    vi.mocked(isDbReady).mockReturnValue(false)
    const res = await req(app, path, method, body)
    expect(res.status).toBe(503)
    const json = await res.json()
    expect(json.ok).toBe(false)
    expect(json.error).toBe('unavailable')
  })
})
